import assert from 'node:assert/strict'
import {mkdirSync, readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const cwd = process.cwd()
const modulePath = process.env.SHIFTQUORUM_PLAYWRIGHT_MODULE
const {chromium} = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright')
const {abi} = await import('genlayer-js')
const {decodeRlp, getBytes} = await import('ethers')
const fixture = JSON.parse(readFileSync(cwd + '/fixtures/recovery.json'))
const demo = JSON.parse(readFileSync(cwd + '/src/studio-demo.json'))
const root = 'http://127.0.0.1:4178'
const actor = '0x' + demo.workspace
const hash = '0x' + '8'.repeat(64)
const initial = {revision: 1, assignments: {welcome:'maple',runner:'maple',bench:'reed',inventory:'cedar'}, workload:{maple:120,reed:60,cedar:60}, request:'initial'}
const repaired = {revision: 2, predecessor: 1, request:'maple-left', workload:{oak:60,ash:60,reed:60,cedar:60}, assignments:{...initial.assignments, welcome:'oak',runner:'ash'}}
const repair = {kind:'recovery',status:'repaired',request:'maple-left',number:1,revision:2,from_revision:1,version:2,from_version:1,participant:'maple',affected:['runner','welcome'],uncovered:[],replacements:{runner:'ash',welcome:'oak'},feasible:2}
const noFit = {...repair,status:'no_fit',request:'reed-left',number:2,revision:3,from_revision:2,version:2,from_version:2,participant:'reed',affected:['bench'],uncovered:['bench'],replacements:{},feasible:0}
const inputs = [fixture,...[['maple'],['maple','reed']].map(list=>({...fixture,people:fixture.people.map(p=>list.includes(p.id)?{...p,availability:[]}:p)}))]
const browser = await chromium.launch({executablePath: process.env.SHIFTQUORUM_BROWSER, headless:true})
const artifactDirectory = cwd + '/artifacts/transaction-kit'
mkdirSync(artifactDirectory, {recursive:true})
const artifact = name => artifactDirectory + '/' + name + '.png'
async function context(viewport, wallet = false, mobile = false) {
  const ctx = await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile})
  const control = {price:'1',balance:'0xffffffffffffffff',execution:'FINISHED_WITH_RETURN',evmStatus:'0x1',reads:0}
  if (wallet) await ctx.addInitScript(({actor,hash})=>{
    const handlers = new Map()
    const mock = window.mock = {account:actor,chain:'0xf22f',sends:0,reject:false,delay:0,
      emit(event,value) { for(const fn of handlers.get(event)??[]) fn(value) }}
    window.ethereum={
      on(key,fn){handlers.set(key,[...(handlers.get(key)??[]),fn])},
      removeListener(key,fn){handlers.set(key,(handlers.get(key)??[]).filter(x=>x!==fn))},
      async request({method,params}){
        if(method==='eth_chainId')return mock.chain
        if(method==='eth_accounts'||method==='eth_requestAccounts')return [mock.account]
        if(method==='eth_sendTransaction'){
          mock.sends++
          mock.last=params[0]
          if(mock.delay)await new Promise(resolve=>setTimeout(resolve,mock.delay))
          if(mock.reject)throw Object.assign(Error('Rejected'),{code:4001})
          return hash
        }
        throw Error('Unexpected wallet method: '+method)
      },
    }
  }, {actor,hash})
  await ctx.route('**/*', async route=>{
    const url=route.request().url()
    if(url.startsWith(root+'/'))return route.continue()
    if(!url.startsWith('https://studio.genlayer.com/api'))return route.abort()
    const {method,params,id}=route.request().postDataJSON()
    const response={
      eth_chainId:'0xf22f',
      eth_getTransactionCount:'0x0',
      eth_estimateGas:'0x10000',
      eth_gasPrice:'0x1',
      eth_getBalance:control.balance,
      eth_blockNumber:'0x1',
      eth_call:'0x',
      eth_getTransactionReceipt:{status:control.evmStatus,blockNumber:'0x1',transactionHash:hash,logs:[]},
      sim_getFeeConfig:{enabled:true,policy:{genPerTimeUnit:control.price,storageUnitPrice:'1',receiptGasPrice:'1'}},
      sim_estimateTransactionFees:{recommendedPreset:{distribution:{leaderTimeunitsAllocation:'300',validatorTimeunitsAllocation:'300',executionBudgetPerRound:'1000000',rotations:['3']},feeValue:'1000000'}},
    }
    let result = response[method]
    if(method==='gen_call'){
      const call=abi.calldata.decode(getBytes(decodeRlp(params[0].data)[0]))
      const get=k=>call instanceof Map?call.get(k):call[k]
      const [, , discriminator]=get('args')??[]
      const state=wallet
        ? {revision:2,version:2,count:2,last:'maple-left',recoveries:1}
        : {revision:3,version:2,count:3,last:'reed-left',recoveries:2}
      let value={
        event:state, owner:actor, inputs_at:inputs[Number(discriminator)-1],
        schedule_at:Number(discriminator)===1?initial:repaired,
        recovery_page:{records:wallet?[repair]:[noFit,repair],before:0},
        attempt:discriminator==='reed-left'?noFit:repair,
      }[get('')]
      if(get('')==='event')control.reads++
      result={status:{code:0},data:Buffer.from(abi.calldata.encode(typeof value==='string'?value:JSON.stringify(value))).toString('hex')}
    }
    if(method.endsWith('getTransactionByHash')||method==='gen_getTransactionReceipt'){
      const record=params[0]===demo.receipts['maple-left']?repair:noFit
      const call=abi.calldata.makeCalldataObject('recover',[demo.workspace,demo.event,BigInt(record.from_revision),BigInt(record.from_version),record.request,record.participant])
      result={status:'FINALIZED',txExecutionResultName:params[0]===hash?control.execution:'FINISHED_WITH_RETURN',
        txExecutionResult:1,to_address:demo.contract,data:{calldata:{raw:[...abi.calldata.encode(call)]}}}
      if (params[0] === hash && control.evmStatus === '0x0') result = null
    }
    if(result===undefined){
      console.error('Unmocked:',method,JSON.stringify(params).slice(0,160))
      return route.fulfill({json:{jsonrpc:'2.0',id,error:{code:-32601,message:'Unmocked method '+method}}})
    }
    return route.fulfill({json:{jsonrpc:'2.0',id,result}})
  })
  const page = await ctx.newPage()
  page.on('pageerror',error=>console.error('Page error:',error.message))
  page.setDefaultTimeout(7000)
  return {ctx,page,control}
}
async function openReview(page) {
  await page.getByLabel('Volunteer',{exact:true}).selectOption('reed')
  await page.getByRole('button',{name:'Record and recover'}).click()
  const dialog = page.getByRole('dialog',{name:'Review transaction'})
  const sign = dialog.getByRole('button',{name:'Continue to wallet'})
  await dialog.getByText('Consensus fee deposit').waitFor()
  assert.equal(await sign.isEnabled(),true)
  return {dialog,sign}
}
async function noOverflow(page) {
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true)
}
try {
  for(const [name,viewport] of [['desktop',{width:1440,height:1050}],['mobile',{width:390,height:844}]]){
    const {ctx,page,control}=await context(viewport,true,name==='mobile')
    await page.goto(root)
    assert.equal(await page.title(),'ShiftQuorum V1 Intelligent Schedule Recovery')
    let {dialog,sign}=await openReview(page)
    await dialog.getByLabel('Appeal funding').selectOption('high')
    await dialog.getByText('Consensus fee deposit').waitFor()
    assert.equal(await dialog.getByLabel('Appeal funding').inputValue(),'high')
    await noOverflow(page)
    await page.screenshot({path:artifact('fee-review-'+name),animations:'disabled'})
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>window.mock.sends),0)
    if(name==='desktop'){
      ({dialog,sign}=await openReview(page))
      await dialog.getByLabel('Wallet gas limit (optional)').fill('100')
      await sign.click()
      await page.getByRole('alert').getByText(/estimated wallet gas exceeds/).waitFor()
      assert.equal(await page.evaluate(()=>window.mock.sends),0)

      ;({dialog,sign}=await openReview(page))
      control.balance='0x1'
      await sign.click()
      await page.getByRole('alert').getByText(/Insufficient testnet GEN/).waitFor()
      control.balance='0xffffffffffffffff'

      ;({dialog,sign}=await openReview(page))
      control.price='23'
      await sign.click()
      await page.getByRole('alert').getByText(/fee quote changed/).waitFor()

      ;({dialog,sign}=await openReview(page))
      await page.evaluate(()=>{window.mock.chain='0x1';window.mock.emit('chainChanged','0x1')})
      await sign.click()
      await page.getByRole('alert').getByText(/wallet or transaction context changed/).waitFor()
      await page.evaluate(()=>{window.mock.chain='0xf22f';window.mock.emit('chainChanged','0xf22f')})

      ;({dialog,sign}=await openReview(page))
      await page.evaluate(()=>{window.mock.emit('accountsChanged',['0x'+'3'.repeat(40)])})
      await sign.click()
      await page.getByRole('alert').getByText(/wallet or transaction context changed/).waitFor()
      await page.evaluate(()=>{window.mock.emit('accountsChanged',[window.mock.account])})

      ;({dialog,sign}=await openReview(page))
      await page.evaluate(()=>{window.mock.reject=true})
      await sign.click()
      await page.getByRole('alert').getByText(/Wallet request canceled/).waitFor()
      await page.evaluate(()=>{window.mock.reject=false})
      assert.equal(await page.evaluate(()=>window.mock.sends),1)
    }
    ;({dialog,sign}=await openReview(page))
    if(name==='mobile')control.execution='FINISHED_WITH_ERROR'
    await page.evaluate(()=>{window.mock.delay=300})
    // A second synchronous click must never create a second wallet request.
    await sign.evaluate(button=>{button.click();button.click()})
    const readsBeforeFinality = control.reads
    await page.getByText(name==='mobile'?'Finalized without successful contract execution.':'Finalized in Studio simulation.',{exact:false}).waitFor()
    assert.equal(await page.evaluate(()=>window.mock.sends),name==='desktop'?2:1)
    if (name === 'mobile') assert.equal(control.reads, readsBeforeFinality, 'Failed execution must not refresh event state')
    else {
      for (let attempt = 0; attempt < 40 && control.reads <= readsBeforeFinality; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      assert.ok(control.reads > readsBeforeFinality, 'Successful finality must refresh event state')
    }
    const link=await page.getByRole('link',{name:'View transaction'}).getAttribute('href')
    assert.ok(link.endsWith(hash))
    if (name === 'desktop') {
      await page.getByRole('button',{name:'Dismiss'}).click()
      control.evmStatus = '0x0'
      ;({sign}=await openReview(page))
      await sign.click()
      await page.getByText('EVM transaction reverted before GenLayer admission.').waitFor()
      assert.equal(await page.getByRole('button',{name:'Dismiss'}).isEnabled(),true)
      assert.equal(await page.evaluate(()=>window.mock.sends),3)
    }
    await ctx.close()
    console.log(name,'wallet review, preset, cancel, duplicate protection and receipt tracking passed')
  }
  for(const [name,viewport] of [['desktop',{width:1440,height:1050}],['mobile',{width:390,height:844}]]){
    const {page,ctx}=await context(viewport,false,name==='mobile')
    await page.goto(root)
    await page.getByRole('button',{name:'Connect wallet'}).waitFor()
    await page.getByText('Hosted Studio simulation.',{exact:true}).waitFor()
    for(const [link,status,key] of [['Successful Recovery','Schedule repaired','maple-left'],['No Feasible Recovery','No feasible repair','reed-left']]){
      await page.getByRole('link',{name:link}).click()
      await page.getByText(status,{exact:true}).waitFor()
      const receipt=page.getByRole('link',{name:'Verified receipt'})
      await receipt.waitFor()
      assert.equal(await receipt.getAttribute('href'),'https://explorer-studio.genlayer.com/tx/'+demo.receipts[key])
      await noOverflow(page)
    }
    await page.screenshot({path:artifact('wallet-free-reviewer-'+name),fullPage:true,animations:'disabled'})
    await ctx.close()
    console.log(name,'wallet-free reviewer scenarios and exact saved receipt URLs passed')
  }
} finally {
  await browser.close()
}
