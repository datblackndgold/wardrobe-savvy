import * as FileSystem from 'expo-file-system';
import Constants from 'expo-constants';

interface VisionResponse {
  responses: Array<{
    labelAnnotations?: Array<{
      description: string;
      score: number;
    }>;
    imagePropertiesAnnotation?: {
      dominantColors: {
        colors: Array<{
          color: {
            red?: number;
            green?: number;
            blue?: number;
          };
          score: number;
        }>;
      };
    };
  }>;
}

function rgbToColorName(rgb: { red?: number; green?: number; blue?: number }): string {
  if (!rgb || rgb.red === undefined || rgb.green === undefined || rgb.blue === undefined) {
    return 'unknown';
  }

  const red = rgb.red;
  const green = rgb.green;
  const blue = rgb.blue;

  if (red > 200 && green > 200 && blue > 200) return 'white';
  if (red > 200 && green < 100 && blue < 100) return 'red';
  if (green > 200 && red < 100 && blue < 100) return 'green';
  if (blue > 200 && red < 100 && green < 100) return 'blue';
  if (red > 200 && green > 200 && blue < 100) return 'yellow';
  if (red < 50 && green < 50 && blue < 50) return 'black';

  return 'unknown';
}

export async function analyzeImage(uri: string): Promise<{ category: string; color: string; confidence: number }> {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const apiKey = Constants.expoConfig?.extra?.GOOGLE_VISION_API_KEY;

  if (!apiKey) {
    throw new Error('Google Vision API key not found.');
  }

  const body = {
    requests: [
      {
        image: {
          content: base64,
        },
        features: [
          { type: 'LABEL_DETECTION', maxResults: 5 },
          { type: 'IMAGE_PROPERTIES', maxResults: 1 },
        ],
      },
    ],
  };

  const response = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data: VisionResponse = await response.json();

  const labels = data.responses?.[0]?.labelAnnotations || [];
  const topLabel = labels[0]?.description || 'unknown';
  const confidence = labels[0]?.score || 0;

  const colorData = data.responses?.[0]?.imagePropertiesAnnotation?.dominantColors?.colors || [];
  const topRgb = colorData[0]?.color || {};
  const colorName = rgbToColorName(topRgb);

  return {
    category: topLabel.toLowerCase(),
    color: colorName.toLowerCase(),
    confidence,
  };
}
