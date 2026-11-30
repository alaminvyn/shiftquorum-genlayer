import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { abi, createClient } from 'genlayer-js'
import { studionet, testnetBradbury } from 'genlayer-js/chains'

const profile = process.argv[2]
assert.ok(profile === 'studionet' || profile === 'bradbury', 'Usage: node scripts/preflight.mjs studionet|bradbury')
const studio = profile === 'studionet'
const chain = studio ? studionet : testnetBradbury
const endpoint = studio ? studionet.rpcUrls.default.http[0] : process.env.SHIFTQUORUM_TESTNET_RPC
assert.ok(endpoint && new URL(endpoint).protocol === 'https:', 'Set the HTTPS Intelligent Contract RPC in SHIFTQUORUM_TESTNET_RPC')
const genesis = '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4'
const manager = '0x0192C6C9482251790965B7136352B26234d81d79'
const zero = '0x0000000000000000000000000000000000000000'

async function rpc(method, params) {
  const response = await fetch(endpoint, {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}), signal: AbortSignal.timeout(14000)})
  if (!response.ok) throw Error(`${method}: HTTP ${response.status}`)
  const body = await response.json()
  if (body.error) throw Error(`${method}: ${String(body.error.message).slice(0, 600)}`)
  return body.result
}

assert.equal(Number(await rpc('eth_chainId', [])), chain.id, 'Wrong chain ID')
if (studio) {
  assert.equal(typeof (await rpc('sim_getFeeConfig', [])).enabled, 'boolean', 'Studio fee policy is unavailable')
} else {
  const [block, managerCode] = await Promise.all([rpc('eth_getBlockByNumber', ['0x0', false]), rpc('eth_getCode', [manager, 'latest'])])
  assert.equal(block.hash, genesis, 'Wrong genesis')
  assert.ok(managerCode && managerCode !== '0x', 'Bradbury Phase 3 AddressManager not found')
}

const code = await readFile(new URL('../contracts/shiftquorum.py', import.meta.url), 'utf8')
const args = abi.calldata.encode(abi.calldata.makeCalldataObject(undefined, [], undefined))
const result = await rpc('gen_call', [{type: 'deploy', from: '0x0000000000000000000000000000000000000001', to: zero,
  data: abi.transactions.serialize([code, args, false])}])
assert.ok(result === '00' || result === '0x00' || result?.status?.code === 0, `Unsigned constructor failed: ${JSON.stringify(result)}`)
const client = createClient({chain, endpoint})
const quote = await client.estimateTransactionFees({leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 300n})
assert.ok(quote.distribution && quote.feeValue > 0n, 'Fee distribution or deposit is missing')
console.log(`${studio ? 'Hosted Studio simulation' : 'Bradbury Phase 3'}: unsigned constructor succeeded. Quoted deposit ${quote.feeValue} wei.`)
