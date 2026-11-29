import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSearchTerm, requestedModels, extractOrderId } from '../../src/ai/services/localResponse.service.js';
import { buildConversationHistory, truncateForMemory } from '../../src/ai/rag/routing/conversationContext.js';

test('punctuation does not stick to the product search term', () => {
  assert.equal(cleanSearchTerm('CPU i5-12400F giá bao nhiêu, còn hàng không?'), 'CPU i5-12400F');
  assert.equal(cleanSearchTerm('RTX 4060 Ti còn hàng không?'), 'RTX 4060 Ti');
});

test('model numbers are recognised, memory standards alone are not', () => {
  assert.deepEqual(requestedModels('CPU i5-12400F'), ['i512400f']);
  assert.deepEqual(requestedModels('r5 5600g'), ['ryzen55600g']);
  assert.deepEqual(requestedModels('RTX 4060'), ['rtx4060']);
  assert.deepEqual(requestedModels('RAM 16GB DDR4'), []);
});

test('order number asked by the customer is read', () => {
  for (const [message, id] of [['Cho mình xem chi tiết đơn hàng số 1', 1], ['Đơn hàng #1530 đang ở đâu', 1530], ['tra cứu mã đơn 42', 42], ['xem đơn 7 giúp mình', 7]]) assert.equal(extractOrderId(message), id, message);
  for (const message of ['Cho mình xem đơn hàng của mình', 'đơn hàng 2 tuần trước đâu rồi', 'đơn 3 sản phẩm của mình', 'xem 3 đơn gần đây']) assert.equal(extractOrderId(message), null, message);
});

test('a whole recommendation list survives for the follow-up question', () => {
  const list = Array.from({ length: 8 }, (_, i) => `- Card mẫu số ${i + 1} với tên khá dài để giống câu tư vấn thật: ${i + 1}.000.000đ, còn hàng.`).join('\n');
  const history = buildConversationHistory([{ userMessage: 'Tư vấn card', assistantReply: truncateForMemory(list) }]);
  assert.ok(history[1].content.includes('Card mẫu số 8'));
});
