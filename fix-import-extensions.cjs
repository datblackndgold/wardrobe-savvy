const fs = require('fs');
const path = require('path');

const allowedExtensions = ['.ts', '.tsx'];

function processDirectory(dirPath) {
  const files = fs.readdirSync(dirPath);

  for (const file of files) {
    const fullPath = path.join(dirPath, file);

    if (fs.statSync(fullPath).isDirectory()) {
      processDirectory(fullPath);
    } else if (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx')) {
      fixImportsInFile(fullPath);
    }
  }
}

function fixImportsInFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  content = content.replace(
    /from\s+['"](\..*?)(?<!\.ts|\.tsx)['"]/g,
    (match, importPath) => {
      const tsPath = path.resolve(path.dirname(filePath), importPath + '.ts');
      const tsxPath = path.resolve(path.dirname(filePath), importPath + '.tsx');

      if (fs.existsSync(tsPath)) {
        changed = true;
        return `from '${importPath}.ts'`;
      } else if (fs.existsSync(tsxPath)) {
        changed = true;
        return `from '${importPath}.tsx'`;
      }

      return match; // leave unchanged if file not found
    }
  );

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`✅ Fixed: ${filePath}`);
  }
}

processDirectory('./src');
