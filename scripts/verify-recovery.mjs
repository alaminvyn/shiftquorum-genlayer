import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createClient, isSuccessful } from 'genlayer-js'
import { studionet, testnetBradbury } from 'genlayer-js/chains'
import { recoverySnapshotsMatch } from '../src/model.ts'
import { finalizedCallMatches, recoveryReceiptMatches } from '../src/recovery-proof.ts'

const [profile, address, workspace, event, deployId, initialId, repairId, noFitId] = process.argv.slice(2)
assert.ok(profile === 'studionet' || profile === 'bradbury', 'Specify studionet or bradbury')
assert.match(address ?? '', /^0x[0-9a-f]{40}$/i, 'Provide the deployed contract address')
for (const id of [workspace, event]) assert.match(id ?? '', /^[a-z0-9_-]{1,40}$/, 'Provide the workspace and event IDs')
for (const id of [deployId, initialId, repairId, noFitId]) assert.match(id ?? '', /^0x[0-9a-f]{64}$/i, 'Provide four GenLayer transaction IDs')

const studio = profile === 'studionet'
const chain = studio ? studionet : testnetBradbury
const endpoint = studio ? 'https://studio.genlayer.com/api' : process.env.SHIFTQUORUM_TESTNET_RPC
assert.ok(endpoint && new URL(endpoint).protocol === 'https:', 'Provide the HTTPS Bradbury Intelligent Contract endpoint in SHIFTQUORUM_TESTNET_RPC')
const client = createClient({chain, endpoint})
assert.equal(await client.getChainId(), chain.id, 'Network identity mismatch')
if (!studio) {
  const [block, manager] = await Promise.all([
    client.getBlock({blockNumber: 0n}), client.getBytecode({address: '0x0192C6C9482251790965B7136352B26234d81d79'}),
  ])
  assert.equal(block.hash, '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4')
  assert.ok(manager && manager.length > 2, 'Bradbury Phase 3 AddressManager is unavailable')
}

async function finalized(id) {
  const receipt = await client.getTransaction({hash: id})
  assert.equal(receipt.statusName, 'FINALIZED', `${id} is not finalized`)
  assert.ok(isSuccessful(receipt) && receipt.txExecutionResultName === 'FINISHED_WITH_RETURN', `${id} execution failed`)
  assert.equal((receipt.recipient ?? receipt.to_address)?.toLowerCase(), address.toLowerCase(), 'Unexpected recipient')
  return receipt
}

async function read(functionName, ...args) {
  const value = await client.readContract({address, functionName, args: [workspace, event, ...args], transactionHashVariant: 'latest-final'})
  return value ? JSON.parse(value) : null
}

const [deployed, initial, repairReceipt, noFitReceipt, original, repaired, originalInputs, repairedInputs, noFitInputs, latest, third, history, deployment] = await Promise.all([
  client.getContractCode(address), finalized(initialId), finalized(repairId), finalized(noFitId),
  read('schedule_at', 1), read('schedule_at', 2), read('inputs_at', 1), read('inputs_at', 2), read('inputs_at', 3),
  read('event'), read('schedule_at', 3), read('recovery_page', 0), finalized(deployId),
])
const source = await readFile(new URL('../contracts/shiftquorum.py', import.meta.url), 'utf8')
assert.equal(deployed, source, 'Deployed source differs from this checkout')
const receiptSource = studio ? Buffer.from(deployment.data.contract_code, 'base64').toString()
  : deployment.txDataDecoded?.type === 'deploy' ? deployment.txDataDecoded.code : null
assert.equal(receiptSource, source, 'The deployment receipt does not reference the expected source')
assert.ok(finalizedCallMatches(initial, address, 'generate', [workspace, event, 1, 0, original.request]), 'The initial receipt does not match the schedule request')
assert.deepEqual(original.assignments, {bench: 'reed', inventory: 'cedar', runner: 'maple', welcome: 'maple'})
assert.deepEqual(repaired.assignments, {bench: 'reed', inventory: 'cedar', runner: 'ash', welcome: 'oak'})
assert.equal(latest.recoveries, 2)
const [noFit, repair] = history.records
const target = {workspace, event}
assert.equal(repair.feasible, 2, 'Expected two feasible options')
assert.ok(recoverySnapshotsMatch(repair, originalInputs, original, repairedInputs, repaired))
assert.ok(recoveryReceiptMatches(repairReceipt, address, target, repair))
const votes = studio ? Object.keys(repairReceipt.consensus_data?.votes ?? {}).length : Number(repairReceipt.lastRound?.votesRevealed)
assert.ok(votes >= 3, 'The repair receipt must show multi-validator review')
assert.deepEqual(noFit.uncovered, ['bench'])
assert.ok(recoverySnapshotsMatch(noFit, repairedInputs, repaired, noFitInputs, null))
assert.ok(recoveryReceiptMatches(noFitReceipt, address, target, noFit))
assert.equal(latest.revision, 3)
assert.equal(latest.version, 2)
assert.equal(third, null, 'No-fit created an unexpected schedule version')
console.log(JSON.stringify({network: studio ? 'Hosted Studio simulation' : 'Bradbury Phase 3 public testnet', chainId: chain.id,
  address, sourceSha256: createHash('sha256').update(source).digest('hex'), target,
  receipts: {deployId, initialId, repairId, noFitId}, votes, repair, noFit}, null, 2))
