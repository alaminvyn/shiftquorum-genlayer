import { abi, createClient, isSuccessful } from 'genlayer-js'
import { studionet, testnetBradbury } from 'genlayer-js/chains'
import { TransactionHashVariant } from 'genlayer-js/types'

export type Hex = `0x${string}`
type Provider = NonNullable<NonNullable<Parameters<typeof createClient>[0]>['provider']>
const env = import.meta.env ?? {}
const legacyEndpoint = 'https://rpc-bradbury.genlayer.com'
const l2Endpoint = testnetBradbury.rpcUrls.default.http[0]
const mode = env.VITE_SHIFTQUORUM_NETWORK || 'legacy'
const studio = mode === 'studionet'
const phase3 = mode === 'bradbury'
if (!studio && !phase3 && mode !== 'legacy') throw Error('Unknown ShiftQuorum network profile.')
// Phase 2 uses the older receipt tuple. Only the historical configuration loads its SDK.
const [legacySdk, legacyChains] = mode === 'legacy'
  ? await Promise.all([import('genlayer-js-legacy'), import('genlayer-js-legacy/chains')]) : [null, null]
const chain = studio ? studionet : legacyChains ? legacyChains.testnetBradbury : testnetBradbury
const createNetworkClient = (legacySdk?.createClient ?? createClient) as typeof createClient
export const network = {
  label: studio ? 'Hosted Studio' : phase3 ? 'Bradbury Phase 3' : 'Bradbury Phase 2',
  simulation: studio,
  supportsRecovery: studio || phase3,
  hasContractRpc: !phase3 || /^https:\/\//i.test(env.VITE_SHIFTQUORUM_RPC ?? ''),
}
const endpoint = studio ? studionet.rpcUrls.default.http[0] : phase3 && network.hasContractRpc ? env.VITE_SHIFTQUORUM_RPC : phase3 ? l2Endpoint : legacyEndpoint
const walletEndpoint = phase3 ? l2Endpoint : endpoint
export const explorer = studio ? 'https://explorer-studio.genlayer.com' : 'https://scan.bradbury.genlayer.com'
const manager = phase3 ? '0x0192C6C9482251790965B7136352B26234d81d79' : '0x3F71AE080BD6270A91dBcc7960d88797828538E0'
const genesis = '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4'
const chainId = `0x${chain.id.toString(16)}`
export const validAddress = (value: string): value is Hex => /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/.test(value)
export const client = createNetworkClient({ chain, endpoint })
export const wallet = () => (window as Window & { ethereum?: Provider }).ethereum
export type Receipt = Awaited<ReturnType<typeof client.getTransaction>>
export type TxHash = Parameters<typeof client.getTransaction>[0]['hash']
export const validHash = (value: unknown): value is TxHash => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value)
export const succeeded = (receipt: Receipt) => receipt.statusName === 'FINALIZED' && isSuccessful(receipt)

class RpcRateLimit extends Error {
  readonly retryAfter: number
  constructor(retryAfter: number) {
    super(`${network.label} RPC is rate limited. Try again shortly.`)
    this.retryAfter = retryAfter
  }
}

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}), signal: AbortSignal.timeout(18000),
  })
  if (response.status === 429) throw new RpcRateLimit(Number(response.headers.get('retry-after')) || 0)
  if (!response.ok) throw Error(`${network.label} RPC returned HTTP ${response.status}`)
  const data = await response.json()
  if (data.error) throw Error(data.error.message.slice(0, 240))
  return data.result
}

export async function networkCheck() {
  if (!network.hasContractRpc) throw Error('Configure a Bradbury Phase 3 Intelligent Contract RPC.')
  if (studio) {
    const [id, feeConfig] = await Promise.all([rpc<string>('eth_chainId', []), rpc<{enabled?: boolean}>('sim_getFeeConfig', [])])
    if (id !== chainId || typeof feeConfig?.enabled !== 'boolean') throw Error('Hosted Studio network identity mismatch.')
    return
  }
  const [id, block, code] = await Promise.all([
    rpc<string>('eth_chainId', []), rpc<{hash: string}>('eth_getBlockByNumber', ['0x0', false]),
    rpc<string>('eth_getCode', [manager, 'latest']),
  ])
  if (id !== chainId || block?.hash !== genesis || !code || code.length < 4) throw Error(`${network.label} identity mismatch.`)
}

export async function connect() {
  const provider = wallet()
  if (!provider) throw Error('Open ShiftQuorum in a browser with an Ethereum wallet.')
  const accounts = await provider.request({method: 'eth_requestAccounts'}) as Hex[]
  if (!accounts[0] || !validAddress(accounts[0])) throw Error('No wallet account connected.')
  return accounts[0]
}

export async function switchNetwork() {
  const provider = wallet()
  if (!provider) throw Error('Ethereum wallet unavailable.')
  try {
    await provider.request({method: 'wallet_switchEthereumChain', params: [{chainId}]})
  } catch (error) {
    if ((error as {code?: number}).code !== 4902) throw error
    await provider.request({method: 'wallet_addEthereumChain', params: [{chainId, chainName: `GenLayer ${network.label}`,
      nativeCurrency: {name: 'GEN', symbol: 'GEN', decimals: 18}, rpcUrls: [walletEndpoint],
      blockExplorerUrls: [studio ? explorer : 'https://scan.testnet-chain.genlayer.com']}]})
  }
}

async function guardedWallet(account: Hex, awaiting: () => void, beforeSend?: (envelope: Record<string, string>) => Promise<void>) {
  const provider = wallet()
  if (!provider) throw Error('Connect your wallet first.')
  const [id, block, accounts] = await Promise.all([
    provider.request({method: 'eth_chainId'}),
    studio ? null : provider.request({method:'eth_getBlockByNumber',params:['0x0',false]}) as Promise<{hash: string} | null>,
    provider.request({method:'eth_accounts'}) as Promise<string[]>,
    networkCheck(),
  ])
  if (id !== chainId || (!studio && block?.hash !== genesis)) throw Error(`Select ${network.label} using its current RPC URL.`)
  if (accounts[0]?.toLowerCase() !== account.toLowerCase()) throw Error('The active wallet account changed.')
  const guarded: Provider = {
    async request(input: Parameters<Provider['request']>[0]) {
      if (input.method === 'eth_sendTransaction') {
        const envelope = (input.params as unknown[])?.[0] as Record<string, string> | undefined
        if (!envelope?.from || envelope.from.toLowerCase() !== account.toLowerCase() || !envelope.to || !envelope.data) {
          throw Error('The transaction envelope is incomplete or the account changed.')
        }
        if (await provider.request({method: 'eth_chainId'}) !== chainId) throw Error('The wallet network changed before signing.')
        const {from, to, data, value = '0x0', gas} = envelope
        if (beforeSend || !studio) {
          const [estimate, balance, gasPrice] = await Promise.all([
            rpc<Hex>('eth_estimateGas', [{from, to, data, value}]),
            rpc<Hex>('eth_getBalance', [from, 'latest']),
            rpc<Hex>('eth_gasPrice', []),
          ])
          if (gas && BigInt(gas) < BigInt(estimate)) throw Error('Transaction gas cap is below the live estimate.')
          if (BigInt(balance) < BigInt(value) + BigInt(gas ?? estimate) * BigInt(envelope.gasPrice ?? gasPrice)) throw Error('Insufficient testnet GEN for consensus fees and gas.')
        }
        await beforeSend?.(envelope)
        const [latestId, latestAccounts, latestBlock] = await Promise.all([
          provider.request({method: 'eth_chainId'}),
          provider.request({method: 'eth_accounts'}) as string[],
          beforeSend && !studio ? provider.request({method: 'eth_getBlockByNumber', params: ['0x0', false]}) as Promise<{hash: string} | null> : null,
        ])
        if (latestId !== chainId || latestAccounts[0]?.toLowerCase() !== account.toLowerCase() || wallet() !== provider
          || (beforeSend && !studio && latestBlock?.hash !== genesis)) {
          throw Error('The active wallet account or network changed. Review the transaction again.')
        }
        if (beforeSend && (envelope.to.toLowerCase() !== chain.consensusMainContract?.address?.toLowerCase() || envelope.chainId !== chainId)) {
          throw Error('The wallet transaction targets an unexpected chain or consensus contract.')
        }
        awaiting()
      }
      return provider.request(input)
    },
  }
  return guarded
}

export async function signer(account: Hex, awaiting: () => void) {
  return createNetworkClient({chain, endpoint, provider: await guardedWallet(account, awaiting), account})
}

export async function transactionKit(
  account: Hex,
  awaiting: () => void,
  beforeSend: (envelope: Record<string, string>) => Promise<void>,
  onBroadcast: (hash: TxHash) => void,
) {
  const provider = await guardedWallet(account, awaiting, beforeSend)
  const {createTransactionKit} = await import('@genlayer/transaction-kit')
  let sent = false
  return createTransactionKit({
    chain: {...chain, rpcUrls: {...chain.rpcUrls, default: {...chain.rpcUrls.default, http: [endpoint]}}},
    account,
    provider: {
      async request({method, params}) {
        if (method === 'eth_call') return rpc('eth_call', params ?? [])
        if (method === 'eth_chainId' || method === 'eth_accounts') return provider.request({method})
        if (method !== 'eth_sendTransaction' || sent) throw Error('Unexpected wallet request during transaction approval.')
        sent = true
        const hash = await provider.request({method, params})
        if (typeof hash === 'string' && validHash(hash)) onBroadcast(hash)
        return hash
      },
    },
  })
}

export async function broadcastConsensusId(
  hash: TxHash,
  receipt: {status?: string; transactionHash?: string; to?: string; logs?: {address: string; topics: string[]}[]},
  consensusAddress?: Hex,
) {
  const consensus = consensusAddress?.toLowerCase()
  if (!consensus || receipt.status !== '0x1' || receipt.transactionHash?.toLowerCase() !== hash.toLowerCase()
    || receipt.to?.toLowerCase() !== consensus) return null
  const {id} = await import('ethers')
  const newTransaction = id('NewTransaction(bytes32,address,address)')
  const createdTransaction = id('CreatedTransaction(bytes32,uint256)')
  const txIds = (topic: string, consensusOnly: boolean) => new Set((receipt.logs ?? [])
    .filter(log => log.topics[0] === topic && (!consensusOnly || log.address.toLowerCase() === consensus))
    .map(log => log.topics[1]).filter(validHash))
  const announced = txIds(newTransaction, true)
  const ids = announced.size ? announced : txIds(createdTransaction, false)
  return ids.size === 1 ? [...ids][0] : null
}

export async function fees() {
  const {distribution, feeValue, messageAllocations} = await client.estimateTransactionFees({
    leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 300n,
  })
  return {distribution, feeValue, messageAllocations}
}

export async function writeFees(signed: Awaited<ReturnType<typeof signer>>, address: Hex, functionName: string, args: (string | number)[]) {
  if (!network.supportsRecovery) return fees()
  const {distribution, feeValue, messageAllocations} = await signed.estimateTransactionFeesForWrite({
    address, functionName, args, leaderOnly: false, transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
    leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 300n,
  })
  return {distribution, feeValue, messageAllocations}
}

const immutableReads = new Map<string, Promise<unknown>>()

export function read<T>(address: Hex, method: string, args: (string | number)[], json = true): Promise<T | null> {
  if (!['attempt', 'inputs_at', 'schedule_at'].includes(method)) return readFinal<T>(address, method, args, json)
  const key = JSON.stringify([address.toLowerCase(), method, args, json])
  const pending = immutableReads.get(key)
  if (pending) return pending as Promise<T | null>
  const next = readFinal<T>(address, method, args, json).then(value => {
    if (value === null) immutableReads.delete(key)
    return value
  }, error => {
    immutableReads.delete(key)
    throw error
  })
  if (immutableReads.size >= 128) immutableReads.delete(immutableReads.keys().next().value!)
  immutableReads.set(key, next)
  return next
}

async function readFinal<T>(address: Hex, method: string, args: (string | number)[], json: boolean): Promise<T | null> {
  if (!network.hasContractRpc) throw Error('Configure a Bradbury Phase 3 Intelligent Contract RPC.')
  const encoded = abi.calldata.encode(abi.calldata.makeCalldataObject(method, args, undefined))
  const params = [{
    type: 'read', from: '0x0000000000000000000000000000000000000000', to: address,
    ...(!network.supportsRecovery ? {status: 'finalized'} : {transaction_hash_variant: 'latest-final'}),
    data: abi.transactions.serialize([encoded, false]),
  }]
  type ReadResponse = string | {data: string; status: {code: number; message: string}}
  let response: ReadResponse
  try {response = await rpc<ReadResponse>('gen_call', params)} catch (error) {
    if (!(error instanceof RpcRateLimit)) throw error
    await new Promise(resolve => setTimeout(resolve, Math.min(Math.max(error.retryAfter, 2), 8) * 1000))
    response = await rpc<ReadResponse>('gen_call', params)
  }
  if (typeof response !== 'string' && response.status.code !== 0) throw Error(response.status.message)
  const bytes = (typeof response === 'string' ? response : response.data).replace(/^0x/, '').match(/../g) ?? []
  const value = abi.calldata.decode(Uint8Array.from(bytes, byte => parseInt(byte, 16)))
  return typeof value === 'string' && value ? (json ? JSON.parse(value) : value) as T : null
}
