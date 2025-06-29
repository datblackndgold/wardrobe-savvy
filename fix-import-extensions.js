// fix-import-extensions.js
const fs = require('fs');
const path = require('path');

const isTSFile = (file) => file.endsWith('.ts') || file.endsWith('.tsx');
const importRegex = /(?<=from\s+['"])(\.\/.*?)(?=['"])/g;

const fixImportsInFile = (filePath) => {
  const content = fs.readFileSync(filePath, 'utf8');
  const fixedContent = content.replace(importRegex, (match) => {
    if (match.endsWith('.ts') || match.endsWith('.tsx') || match.endsWith('.js') || match.endsWith('.json')) {
      return match;
    }
    return `${match}.js`;
  });

  fs.writeFileSync(filePath, fixedContent, 'utf8');
  console.log(`✔ Updated: ${filePath}`);
};

const walkDir = (dir) => {
  fs.readdirSync(dir).forEach((file) => {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      walkDir(fullPath);
    } else if (isTSFile(fullPath)) {
      fixImportsInFile(fullPath);
    }
  });
};

walkDir('./');
