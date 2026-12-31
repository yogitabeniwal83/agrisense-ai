export const DISEASE_KNOWLEDGE_SEEDS = [
  {
    cropCode: 'TOMATO',
    diseaseCode: 'TOMATO_EARLY_BLIGHT',
    name: 'Early blight',
    summary:
      'A leaf-spot disease that can cause concentric brown lesions and premature leaf loss. Confirm the diagnosis before treatment.',
    symptoms: [
      'Brown leaf spots that may develop concentric rings',
      'Yellowing around older leaf lesions',
      'Premature loss of affected lower leaves',
    ],
    prevention: [
      'Use clean planting material and rotate away from solanaceous crops',
      'Keep foliage dry where practical and avoid overhead irrigation late in the day',
      'Remove heavily affected plant debris using locally approved practices',
    ],
    nextSteps: [
      'Inspect multiple plants and both leaf surfaces before acting',
      'Consult a local agronomist or extension professional for confirmation',
      'Use only locally registered crop-protection products and label directions',
    ],
  },
  {
    cropCode: 'POTATO',
    diseaseCode: 'POTATO_LATE_BLIGHT',
    name: 'Late blight',
    summary:
      'A rapidly developing disease that may produce water-soaked lesions and white growth in humid conditions. Prompt expert confirmation is important.',
    symptoms: [
      'Irregular water-soaked lesions that become brown or black',
      'Pale or white growth near lesion margins in humid weather',
      'Rapid collapse of affected foliage in favorable conditions',
    ],
    prevention: [
      'Use certified disease-free seed and remove volunteer host plants',
      'Improve airflow and avoid prolonged leaf wetness where practical',
      'Monitor regional disease advisories during cool, humid weather',
    ],
    nextSteps: [
      'Isolate and document suspicious plants for expert review',
      'Contact a local agronomist or extension professional promptly',
      'Use only locally registered crop-protection products and label directions',
    ],
  },
] as const;
