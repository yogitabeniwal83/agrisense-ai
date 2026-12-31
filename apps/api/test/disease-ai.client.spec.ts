import { ConfigService } from '@nestjs/config';
import { DiseaseAiClient } from '../src/modules/disease-detections/disease-ai.client';

const file = {
  buffer: Buffer.from('image'),
  mimetype: 'image/png',
  originalname: 'leaf.png',
  size: 5,
};

describe('DiseaseAiClient internal authentication', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends the configured bearer token to the protected prediction endpoint', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(predictionResponse());
    const client = createClient('disease-test-internal-token');

    await client.predict(file, 'TOMATO');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai.test/api/v1/disease/predict',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer disease-test-internal-token' },
      }),
    );
  });

  it('does not call prediction without an internal credential', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const client = createClient('');

    await expect(client.predict(file, 'TOMATO')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_AI_AUTH_UNCONFIGURED' }),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps an AI authentication rejection without exposing credentials', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: { code: 'AI_UNAUTHORIZED', message: 'Internal service authorization failed' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const client = createClient('incorrect-token');

    await expect(client.predict(file, 'TOMATO')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_AI_AUTH_FAILED' }),
    });
  });

  it('calls the readiness endpoint without internal credentials', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ready', supportedCrops: ['TOMATO'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const client = createClient('disease-test-internal-token');

    await expect(client.supportsCrop('TOMATO')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai.test/ready',
      expect.not.objectContaining({ headers: expect.anything() }),
    );
  });
});

function createClient(token: string) {
  return new DiseaseAiClient(
    new ConfigService({
      disease: {
        aiServiceUrl: 'http://ai.test',
        aiInternalToken: token,
        requestTimeoutMs: 1_000,
      },
    }),
  );
}

function predictionResponse() {
  return new Response(
    JSON.stringify({
      model: { name: 'test-model', version: '1', backend: 'mock' },
      cropCode: 'TOMATO',
      predictedClass: 'Tomato___healthy',
      diseaseCode: null,
      diseaseName: null,
      isHealthy: true,
      confidence: 0.9,
      topPredictions: [{ className: 'Tomato___healthy', diseaseCode: null, confidence: 0.9 }],
      imageQuality: {
        acceptable: true,
        width: 320,
        height: 320,
        brightness: 100,
        sharpness: 20,
        reasons: [],
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}
