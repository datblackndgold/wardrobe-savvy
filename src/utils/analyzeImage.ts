import Constants from 'expo-constants';

const GOOGLE_VISION_API_KEY = Constants.expoConfig?.extra?.GOOGLE_VISION_API_KEY;

type VisionResponse = {
  labelAnnotations?: { description: string; score: number }[];
  imagePropertiesAnnotation?: {
    dominantColors: {
      colors: { color: { red: number; green: number; blue: number } }[];
    };
  };
};

export async function analyzeImage(base64: string): Promise<{ category: string; color: string; confidence: number }> {
  if (!GOOGLE_VISION_API_KEY) {
    throw new Error("Google Vision API key not found in Constants.");
  }

  const body = {
    requests: [
      {
        image: { content: base64 },
        features: [
          { type: "LABEL_DETECTION", maxResults: 10 },
          { type: "IMAGE_PROPERTIES" },
        ],
      },
    ],
  };

  const response = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${GOOGLE_VISION_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );

  const result = await response.json();
  const annotations: VisionResponse = result.responses?.[0];

  const labels = annotations?.labelAnnotations || [];

  // Define possible clothing categories
  const clothingCategories = ['t-shirt', 'shirt', 'jacket', 'dress', 'sweater', 'pants', 'shorts', 'skirt', 'hoodie', 'jeans', 'tank top', 'blazer', 'coat'];

  const matchedLabel = labels.find(label =>
    clothingCategories.some(cat => label.description.toLowerCase().includes(cat))
  );

  const category = matchedLabel?.description || 'Clothing';
  const confidence = matchedLabel?.score || 0;

  // Color Detection
  const rgb = annotations?.imagePropertiesAnnotation?.dominantColors?.colors?.[0]?.color;
  const color = rgb ? rgbToColorName(rgb) : 'Unknown';

  return { category, color, confidence };
}

function rgbToColorName({ red, green, blue }: { red: number; green: number; blue: number }): string {
  const knownColors: { name: string; r: number; g: number; b: number }[] = [
    // REDS
    { name: 'Red', r: 255, g: 0, b: 0 },
    { name: 'Maroon', r: 128, g: 0, b: 0 },
    { name: 'Crimson', r: 220, g: 20, b: 60 },
    { name: 'Burgundy', r: 128, g: 0, b: 32 },
    { name: 'Rose', r: 255, g: 102, b: 204 },

    // ORANGES
    { name: 'Orange', r: 255, g: 165, b: 0 },
    { name: 'Dark Orange', r: 255, g: 140, b: 0 },
    { name: 'Coral', r: 255, g: 127, b: 80 },
    { name: 'Peach', r: 255, g: 218, b: 185 },

    // YELLOWS
    { name: 'Yellow', r: 255, g: 255, b: 0 },
    { name: 'Gold', r: 255, g: 215, b: 0 },
    { name: 'Mustard', r: 255, g: 219, b: 88 },
    { name: 'Beige', r: 245, g: 245, b: 220 },

    // GREENS
    { name: 'Green', r: 0, g: 128, b: 0 },
    { name: 'Olive', r: 128, g: 128, b: 0 },
    { name: 'Lime', r: 0, g: 255, b: 0 },
    { name: 'Mint', r: 189, g: 252, b: 201 },
    { name: 'Teal', r: 0, g: 128, b: 128 },
    { name: 'Emerald', r: 80, g: 200, b: 120 },

    // BLUES
    { name: 'Blue', r: 0, g: 0, b: 255 },
    { name: 'Navy', r: 0, g: 0, b: 128 },
    { name: 'Sky Blue', r: 135, g: 206, b: 235 },
    { name: 'Turquoise', r: 64, g: 224, b: 208 },
    { name: 'Cobalt', r: 0, g: 71, b: 171 },
    { name: 'Royal Blue', r: 65, g: 105, b: 225 },

    // PURPLES
    { name: 'Purple', r: 128, g: 0, b: 128 },
    { name: 'Lavender', r: 230, g: 230, b: 250 },
    { name: 'Violet', r: 238, g: 130, b: 238 },
    { name: 'Plum', r: 142, g: 69, b: 133 },

    // PINKS
    { name: 'Pink', r: 255, g: 192, b: 203 },
    { name: 'Hot Pink', r: 255, g: 105, b: 180 },
    { name: 'Magenta', r: 255, g: 0, b: 255 },

    // BROWNS
    { name: 'Brown', r: 139, g: 69, b: 19 },
    { name: 'Tan', r: 210, g: 180, b: 140 },
    { name: 'Chocolate', r: 210, g: 105, b: 30 },
    { name: 'Khaki', r: 195, g: 176, b: 145 },

    // BLACK/WHITE/GRAY
    { name: 'Black', r: 0, g: 0, b: 0 },
    { name: 'White', r: 255, g: 255, b: 255 },
    { name: 'Gray', r: 128, g: 128, b: 128 },
    { name: 'Light Gray', r: 211, g: 211, b: 211 },
    { name: 'Charcoal', r: 54, g: 69, b: 79 },

    // OTHER
    { name: 'Multicolor', r: 127, g: 127, b: 127 }, // fallback default
  ];

  let closest = knownColors[0];
  let minDistance = Infinity;

  for (const color of knownColors) {
    const distance = Math.sqrt(
      Math.pow(red - color.r, 2) +
      Math.pow(green - color.g, 2) +
      Math.pow(blue - color.b, 2)
    );

    if (distance < minDistance) {
      minDistance = distance;
      closest = color;
    }
  }

  return closest.name;
}

