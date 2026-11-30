import { expect, test, vi } from 'vitest';
import { getOpenCodeModels } from './opencode-models';

test('loads chat models and their listed token prices from a mocked catalog', async () => {
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    expect(init?.headers).toMatchObject({ authorization: 'Bearer oc_sk-test' });
    return new Response(
      JSON.stringify({
        data: [
          {
            id: 'kimi-k3',
            name: 'Kimi K3',
            type: 'chat',
            cost: { text: { input: { price: 2 }, output: { price: 10 } } },
          },
          { id: 'image-gen', name: 'Image tool', type: 'image' },
        ],
      }),
    );
  });
  const models = await getOpenCodeModels(
    'oc_sk-test',
    'https://opencode.ai/inference/v1/models',
    request,
  );
  expect(models).toEqual([{ id: 'kimi-k3', name: 'Kimi K3', inputPrice: 2, outputPrice: 10 }]);
});
