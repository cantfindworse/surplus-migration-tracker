// Brings history.json up to date with the migration vault's deposit and withdrawal events.
// Run by the scheduled GitHub Action; needs Node 18 or newer and no packages.
import { readFile, writeFile } from 'node:fs/promises';

const RPCS = ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'];
const CONFIG_URL = 'https://api.surplusintelligence.ai/api/token-migration/config';
const FALLBACK_VAULT = '0x0d2AdcD89635cF12cf814269d771Cf50c81DB5e8';
const SPAN = 50000;                 // widest block range the public RPC accepts per request
const DEPOSIT = '0x6ac69dec976af8cb9b32900d98d7b22bb9532563aa6f5a09d50ee067b916cbd9';   // DepositIssued(address,uint256,uint256)
const WITHDRAW = '0x453e0aa7a6638ddef6d771125af4d3879d03161ca563c63b82fc7ca368d43cc2';  // LedgerWithdrawn(address,uint256)
const FILE = new URL('./history.json', import.meta.url);

async function rpc(method, params) {
  let lastError;
  for (const url of RPCS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
        const json = await res.json();
        if (json.error) throw new Error(json.error.message);
        return json.result;
      } catch (e) { lastError = e; await new Promise(r => setTimeout(r, 1500)); }
    }
  }
  throw lastError;
}

async function vaultAddress() {
  try {
    const s = (await (await fetch(CONFIG_URL)).json()).settings;
    if (/^0x[0-9a-fA-F]{40}$/.test(s.vault)) return s.vault;
  } catch (e) { /* fall through */ }
  return FALLBACK_VAULT;
}

const tokens = hex => Math.round(Number(BigInt(hex) / 10n ** 12n) / 1e4) / 100;   // 18 decimals -> whole tokens, 2 places

const history = JSON.parse(await readFile(FILE, 'utf8'));
const vault = await vaultAddress();
const head = parseInt(await rpc('eth_blockNumber', []), 16) - 20;   // stay a few blocks behind the tip
const seen = new Set(history.ev.map(e => e[5] + ':' + e[6]));
let added = 0;

for (let from = history.toBlock + 1; from <= head; from += SPAN) {
  const to = Math.min(head, from + SPAN - 1);
  const logs = await rpc('eth_getLogs', [{ address: vault, fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16) }]);
  for (const l of logs) {
    const kind = l.topics[0] === DEPOSIT ? 0 : l.topics[0] === WITHDRAW ? 1 : null;
    if (kind === null) continue;
    const logIndex = parseInt(l.logIndex, 16), id = l.transactionHash + ':' + logIndex;
    if (seen.has(id)) continue;
    seen.add(id);
    let ts = l.blockTimestamp ? parseInt(l.blockTimestamp, 16) : null;
    if (ts === null) ts = parseInt((await rpc('eth_getBlockByNumber', [l.blockNumber, false])).timestamp, 16);
    history.ev.push([parseInt(l.blockNumber, 16), ts, kind, '0x' + l.topics[1].slice(26), tokens('0x' + l.data.slice(2, 66)), l.transactionHash, logIndex]);
    added++;
  }
  history.toBlock = to;
}

history.ev.sort((a, b) => a[0] - b[0] || a[6] - b[6]);
// Only rewrite the file when there is something new, so quiet periods make no commits.
if (added > 0) await writeFile(FILE, JSON.stringify(history));
console.log(`vault ${vault}: ${added} new events, ${history.ev.length} total, through block ${history.toBlock}`);
