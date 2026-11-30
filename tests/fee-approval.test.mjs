import assert from 'node:assert/strict'
import test from 'node:test'
import { createTransactionKit } from '@genlayer/transaction-kit'
import { studionet } from 'genlayer-js/chains'
import { allocation, estimateReview, parseGasCeiling, verifyApproval } from '../src/fee-approval.ts'

const address = '0x' + '1'.repeat(40)
const hash = '0x' + '2'.repeat(64)
const deploy = {kind: 'deploy', code: 'print(1)', args: []}
const write = {kind: 'write', address, method: 'recover', args: ['work', 'event', 2, 2, 'request', 'reed']}

function mockKit(t) {
  let timeUnitPrice = '1'
  const envelopes = []
  const responses = {
    sim_getFeeConfig: () => ({enabled: true, policy: {genPerTimeUnit: timeUnitPrice, storageUnitPrice: '1', receiptGasPrice: '1'}}),
    eth_getTransactionCount: () => '0x0',
    eth_estimateGas: () => '0x10000',
    eth_gasPrice: () => '0x1',
    eth_blockNumber: () => '0x1',
    eth_getTransactionReceipt: () => ({status: '0x1', blockNumber: '0x1', transactionHash: hash, logs: []}),
  }
  t.mock.method(globalThis, 'fetch', async (_url, {body}) => {
    const {method, id} = JSON.parse(body)
    assert.ok(method in responses, method)
    return Response.json({jsonrpc: '2.0', id, result: responses[method]()})
  })
  const kit = createTransactionKit({
    chain: studionet,
    account: address,
    provider: {async request({method, params}) {
      if (method === 'eth_call') return '0x'
      assert.equal(method, 'eth_sendTransaction')
      envelopes.push(params[0])
      return hash
    }},
  })
  return {kit, envelopes, setPrice: value => {timeUnitPrice = value}}
}
const estimate = (kit, tx, preset = 'standard') => estimateReview(kit, tx, preset, allocation, 3)

test('official kit with the pinned SDK quotes and encodes both deploys and recovery writes', async t => {
  const {kit, envelopes} = mockKit(t)
  for (const tx of [deploy, write]) {
    const review = await estimate(kit, tx)
    assert.equal(review.quote.verification.status, 'verified')
    assert.equal(review.quote.distribution.appealRounds, 3n)
    assert.deepEqual(review.quote.distribution.rotations, [3n, 3n, 3n, 3n])
    assert.equal(review.quote.distribution.leaderTimeunitsAllocation, 300n)
    assert.equal(review.quote.distribution.validatorTimeunitsAllocation, 300n)
    assert.ok(review.quote.feeValue > 0n)
    const result = await kit.submit(review.quote, tx)
    assert.equal(result.genlayerTxId, hash)
    assert.equal(result.evmTxHash, hash)
    assert.equal(BigInt(envelopes.at(-1).value), review.quote.feeValue)
    assert.equal(envelopes.at(-1).from.toLowerCase(), address)
    assert.equal(BigInt(envelopes.at(-1).chainId), BigInt(studionet.id))
  }
  assert.equal(envelopes.length, 2)
  assert.notEqual(envelopes[0].data, envelopes[1].data)
})

test('approval rejects changed policy, preset, expired quotes, altered deposit, and excess gas', async t => {
  const {kit, envelopes, setPrice} = mockKit(t)
  const review = await estimate(kit, write)
  const approval = {review, gasCeiling: 65536n}
  const envelope = {value: '0x' + review.quote.total.toString(16), gas: '0x10000'}
  verifyApproval(approval, await estimate(kit, write), envelope)
  assert.throws(() => verifyApproval(approval, review, {...envelope, value: '0x0'}), /deposit differs/)
  assert.throws(() => verifyApproval(approval, review, {...envelope, gas: '0x10001'}), /exceeds your gas limit/)
  const high = await estimate(kit, write, 'high')
  assert.equal(high.quote.distribution.appealRounds, 5n)
  assert.throws(() => verifyApproval(approval, high, envelope), /quote changed/)
  assert.throws(() => verifyApproval({...approval, review: {...review, expiresAt: 0}}, review, envelope), /expired/)
  setPrice('23')
  const latest = await estimate(kit, write)
  assert.throws(() => verifyApproval(approval, latest, envelope), /quote changed/)
  assert.equal(envelopes.length, 0)
})

test('fee review rejects mismatched and unavailable policy and unexpected outgoing message fees', async t => {
  const {kit} = mockKit(t)
  const base = (await estimate(kit, write)).quote
  for (const status of ['mismatch', 'unavailable']) {
    const mocked = {...kit, estimate: async () => ({...base, verification: {status}})}
    await assert.rejects(estimate(mocked, write), /could not be verified/)
  }
  const outgoingMessage = {...kit, estimate: async () => ({...base, distribution: {...base.distribution, totalMessageFees: 1n}})}
  await assert.rejects(estimate(outgoingMessage, write), /unexpected deposit or transfer/)
  assert.equal(parseGasCeiling(''), null)
  assert.equal(parseGasCeiling('65536'), 65536n)
  for (const value of ['1e6', '-1', '0', '1.5', ' 34']) assert.throws(() => parseGasCeiling(value), /positive whole number/)
})
