import { createRequire } from 'node:module';
import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import { NATIVE_MINT, TOKEN_2022_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync, unpackMint } from '@solana/spl-token';
import BN from 'bn.js';
import bs58 from 'bs58';
import { bytes, HttpError, requireValue } from './http.js';
import { hash } from './metadata.js';
import { mainnetGenesis } from './settings.js';

// The published SDK's CJS entry works in Node 22 with its Anchor dependency.
const require = createRequire(import.meta.url);
const { OnlinePumpSdk, PUMP_PROGRAM_ID, PUMP_SDK, getBuyTokenAmountFromSolAmount } = require('@pump-fun/pump-sdk');

export const pumpProgram = PUMP_PROGRAM_ID.toBase58();
const sdkVersion = '4.3.1';
const packetBytes = 1232;

export function openPump(settings) {
  const rpcUrl = settings.rpcUrl;
  const connection = new Connection(rpcUrl, {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(12000) }),
  });
  const online = new OnlinePumpSdk(connection);
  let lastVerified = 0;

  async function verifyNetwork() {
    if (lastVerified && Date.now() - lastVerified < 60_000) return;
    requireValue(await connection.getGenesisHash() === mainnetGenesis, 503, 'The configured RPC is not Solana Mainnet.');
    lastVerified = Date.now();
  }

  async function simulate(transaction, payer, fee) {
    const balance = await connection.getBalanceAndContext(payer, { commitment: 'confirmed' });
    const response = await fetch(rpcUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'simulateTransaction',
        params: [transaction, { encoding: 'base64', sigVerify: false, commitment: 'confirmed',
          minContextSlot: balance.context.slot, accounts: { encoding: 'base64', addresses: [payer.toBase58()] } }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const value = response.ok ? (await response.json()).result?.value : null;
    requireValue(value && Object.hasOwn(value, 'err'), 503, 'Mainnet could not check the unsigned transaction. Try again.');
    if (value.err) {
      if (value.err === 'AccountNotFound' || value.err === 'InsufficientFundsForFee' ||
        value.logs?.some((line) => typeof line === 'string' && /insufficient lamports|insufficient funds/i.test(line))) {
        throw new HttpError(422, 'This wallet needs enough Mainnet SOL for fees, account deposits and any optional buy.');
      }
      throw new HttpError(422, 'Mainnet rejected the unsigned Pump transaction during preflight.');
    }
    const before = value.preBalances?.[0] ?? balance.value;
    const after = value.postBalances?.[0] ?? value.accounts?.[0]?.lamports;
    const debit = before - after;
    requireValue(Number.isSafeInteger(debit) && debit >= fee && (value.fee == null || value.fee === fee), 503,
      'Mainnet could not provide a consistent fee estimate.');
    return { debit, payerBalance: before, unitsConsumed: value.unitsConsumed };
  }

  async function prepare({ creator, mint, uri, token }) {
    await verifyNetwork();
    requireValue(typeof uri === 'string' && uri.startsWith('https://') && Buffer.byteLength(uri) <= 200, 503,
      'Configure stable HTTPS metadata storage for this mint.');
    const payer = new PublicKey(creator);
    const mintKey = new PublicKey(mint);
    requireValue(await connection.getAccountInfo(mintKey, 'confirmed') === null, 409, 'This mint is already in use. Recover the original release.');
    const budget = new BN(token.buyLamports);
    const instructions = [
      await PUMP_SDK.createV2Instruction({
        mint: mintKey, name: token.name, symbol: token.symbol, uri,
        creator: payer, user: payer, mayhemMode: false, holderReward: false,
      }),
    ];
    let minTokensOut = '0';
    if (!budget.isZero()) {
      const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig()]);
      const amount = getBuyTokenAmountFromSolAmount({
        global, feeConfig, mintSupply: null, bondingCurve: null, amount: budget, quoteMint: NATIVE_MINT,
      });
      const minimum = amount.muln(99).divn(100);
      requireValue(!minimum.isZero(), 400, 'The optional buy is below the minimum amount.');
      instructions.push(
        createAssociatedTokenAccountIdempotentInstruction(payer,
          getAssociatedTokenAddressSync(mintKey, payer, false, TOKEN_2022_PROGRAM_ID), payer, mintKey, TOKEN_2022_PROGRAM_ID),
        await PUMP_SDK.getBuyExactQuoteInV3InstructionRaw({
          user: payer, mint: mintKey, spendableQuoteIn: budget, minTokensOut: minimum, tokenProgram: TOKEN_2022_PROGRAM_ID,
        }),
      );
      minTokensOut = minimum.toString(10);
    }
    const latest = await connection.getLatestBlockhash('confirmed');
    const tx = new Transaction({ feePayer: payer, ...latest }).add(...instructions);
    let unsigned;
    try { unsigned = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'); }
    catch { throw new HttpError(422, 'The Pump instructions exceed Solana’s transaction size limit.'); }
    const fee = (await connection.getFeeForMessage(tx.compileMessage(), 'confirmed')).value;
    requireValue(Number.isSafeInteger(fee), 503, 'This fee quote expired. Prepare a fresh transaction.');
    const estimate = await simulate(unsigned, payer, fee);
    return {
      unsigned, messageHash: hash(tx.serializeMessage()), blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight,
      quote: {
        networkLamports: fee, platformLamports: 0, accountLamports: Math.max(0, estimate.debit - fee - budget.toNumber()),
        buyLamports: token.buyLamports, expectedDebitLamports: estimate.debit, payerBalanceLamports: estimate.payerBalance,
        minTokensOut, unitsConsumed: estimate.unitsConsumed, quotedAt: new Date().toISOString(),
      },
    };
  }

  async function broadcast(signed, expectedSignature) {
    await verifyNetwork();
    const signature = await connection.sendRawTransaction(Buffer.from(signed, 'base64'), { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 0 });
    requireValue(signature === expectedSignature, 503, 'The RPC returned a different transaction signature. Check the recorded transaction.');
  }

  async function observe(row) {
    await verifyNetwork();
    const attempt = row.data.attempt;
    const receipt = row.signature ? (await connection.getSignatureStatuses([row.signature], { searchTransactionHistory: true })).value[0] : null;
    if (receipt?.confirmationStatus === 'finalized') {
      if (receipt.err) return { status: 'failed', slot: receipt.slot };
      const result = await connection.getTransaction(row.signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
      if (!result) return { status: 'confirming' };
      requireValue(result.meta && !result.meta.err && result.transaction.signatures[0] === row.signature
        && hash(result.transaction.message.serialize()) === attempt.messageHash, 409, 'The finalized transaction does not match this launch.');
      const address = new PublicKey(row.mint);
      const mintAccount = await connection.getAccountInfo(address, 'finalized');
      const verified = mintAccount?.owner.equals(TOKEN_2022_PROGRAM_ID) && unpackMint(address, mintAccount, TOKEN_2022_PROGRAM_ID);
      requireValue(verified && verified.isInitialized && verified.decimals === 6, 409, 'The expected Token‑2022 mint could not be verified.');
      return { status: 'confirmed', slot: result.slot, blockTime: result.blockTime,
        actualNetworkLamports: result.meta.fee, actualDebitLamports: result.meta.preBalances[0] - result.meta.postBalances[0] };
    }
    if (receipt) return { status: 'confirming' };
    const height = await connection.getBlockHeight('finalized');
    if (height <= attempt.lastValidBlockHeight) return { status: 'pending' };
    if (await connection.getAccountInfo(new PublicKey(row.mint), 'finalized')) return { status: 'confirming' };
    return { status: 'expired' };
  }

  return { verifyNetwork, prepare, broadcast, observe, connection, sdkVersion };
}

export function readSigned(value, row) {
  const raw = bytes(value, packetBytes, 'The signed transaction is invalid.');
  let tx;
  try { tx = Transaction.from(raw); }
  catch { throw new HttpError(400, 'The wallet did not return a valid Solana transaction.'); }
  requireValue(hash(tx.serializeMessage()) === row.data.attempt.messageHash && tx.feePayer?.toBase58() === row.creator
    && tx.signatures.length === 2 && tx.signatures.some(({ publicKey }) => publicKey.toBase58() === row.mint)
    && tx.verifySignatures() && tx.signature, 400, 'The wallet signatures or transaction do not match the approved quote.');
  return { signed: raw.toString('base64'), signature: bs58.encode(tx.signature) };
}
