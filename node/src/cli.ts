#!/usr/bin/env node
import './quiet.ts';
import './engine.ts';
import { claimStateSentence } from './provider/claim-renew.ts';
import { privateStartLines } from './router/private-start.ts';
import { allowListLines, parseEnclaveImages } from './router/allow-list.ts';
import { refusedText } from './provider/refusal.ts';
import { loadWatched, sawLine, sawText } from './router/watched.ts';
import { keepNoneFrom } from './router/kept.ts';
import { keepDaysFrom } from './router/forget.ts';
import { rpcConnection } from './chain/connect.ts';
import { existsSync, fstatSync, statSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { basename, dirname, extname, join, relative, resolve as resolvePath } from 'node:path';
import { type Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { sendFresh, sendOne } from './chain/send.ts';
import { CLI, NAME, PROVIDER_PORT, PUBLIC_RPC, ROUTER_PORT, TICKER, USDC_MAINNET } from './brand.ts';
import { ACCOUNT, decodeChannel, decodeConfig, decodeProvider, ins, pda, programId, TOKEN_PROGRAM, type ChannelAccount } from './chain/program.ts';
import { checkVouchers, renderVouchers } from './provider/vouchers.ts';
import { ed25519Verify, expand, home, keypairIn, loadKeypair, loadOrCreateKeypair } from './keys.ts';
import { holderCheckText, minShareBpOf } from './router/holdercheck.ts';
import { newWallet, walletNextSteps } from './wallet.ts';
import { amountText, badDestination, howMuch, nobodyPays, tokenAccount, whereTo, whoPays, withdrawal } from './withdraw.ts';
import { cannotClose, closing, hasLeft, leaveLines, leftLines, STOP_IT, type Runs, type Standing } from './leave.ts';
import { carrierLine, couldLend, joinAsk, joinedLines, joinListing, joinName, joinNeed, joinShort, joinWay, lendProblem, lendSettings, type Lending, mayCarry, modelServer, NO_CARRIER, payAddress, pickCarrier, type CarrierSeen } from './provider/join.ts';
import { LOOK_MS, Mover } from './provider/move.ts';
import { askToPay, paidForLine, paidListing, payerAt } from './provider/paidfor.ts';
import { inkOf, joinedRows, PLAIN, readyText, row, tilde, wrap, type Short } from './provider/window.ts';
import { DOOR_PATH } from './wire-door.ts';
import { qrText } from './qr.ts';
import { createInterface } from 'node:readline/promises';
import { buffer } from 'node:stream/consumers';
import { holderFirstLine, holderHoursNodeText, holderSlotsNote, holdersFirstNodeText, holdersOnlyNote, HolderBook, operatorTieNodeText, sharePct, type HolderSlotsSeen, type HolderTier } from './holder.ts';
import { estimateInputTokens, perMillion, usd } from './pricing.ts';
import { frameMsFrom } from './provider/pace.ts';
import { readProviderConfig } from './provider/config-file.ts';
import { addPictures, APP_NAME, findPictureApp, painterOffers, picturesAdded, readerAmong } from './provider/pictures.ts';
import { elsewhereLine, elsewhereLog, runsElsewhere } from './provider/elsewhere.ts';
import { announceLine, LAN_PORT, lanAnsweredLine, lanFlag, lanLastAskedLine, lanLeaningLine, listensOnlyStatusLine } from './lan.ts';
import { knowsSentence } from './known.ts';
import { PACKAGE_VERSION } from './version.ts';
import { asTyped, COMMANDS, PROVIDER_COMMANDS, saysCommands, unknownCommand } from './suggest.ts';
import { feesLine, FEE_FLOOR_LAMPORTS, NODE_VERSION, ProviderNode, REDEEM_FEE_LAMPORTS, REDEEM_MIN_UNITS, type ProviderConfig } from './provider/node.ts';
import { Channels } from './router/channels.ts';
import { newcomersFrom, newcomersLine, NEWCOMER_ROUTES } from './router/newcomers.ts';
import { atOnceFrom } from './router/doors.ts';
import { parseAliases, parseCeiling, ROUTES, Stats, type Route } from './router/policy.ts';
import { Registry } from './router/registry.ts';
import { DEFAULT_REFRESH_SECS, Router } from './router/server.ts';
import { mcpPrivate, mcpNear, rootSpendHint, serveMcp, type McpOptions } from './mcp.ts';
import { inAYear, rowsIn, type Comes, type Statement } from './statement.ts';
import { hold } from './check.ts';
import { calendarOf, CALLED, dueOf, titleOf, todayNo } from './due.ts';
import { effortIn, refusesEffort } from './effort.ts';
import { besideEachOther, fill, languageIn, paperOf, partFor, textOf, toLookAt, WRITES_WELL, type Part } from './translating.ts';
import { asRead } from './translate.ts';
import { drawingOf, drawSite, extOf, keepIn, nameFor, pictureIn, ratioOf, wordsToDraw, type Picture } from './drawing.ts';
import { aheadText, changesText, chargesOn, contractLines, goesOutIn, goesOutText, heldIn, heldText, labsOn, linesText, resultsIn, resultsText, statementOn, versionsIn, worthIn, worthText } from './letter.ts';
import { lookedLine, lookUp } from './amounts.ts';
import { datedLine, lookUpDays, lookUpDaysOf } from './days.ts';
import { lookUpQuotes, quotedLine, VERSIONS } from './quotes.ts';
import { batchRows, MOST_AT_ONCE, runBatch } from './batch.ts';
import { modelsOf, scattering } from './scattering.ts';
import { asksFor, cellsIn, columnsIn, eachLine, filesIn, jobOf, lookedUp, orderIn, pathIn, saidOf, Sheet, throughAll, type Order, type TwoWays, type Whose } from './each.ts';
import { kindOf, papersIn, Shelf, statementsIn, wordsIn, type Papers } from './shelf.ts';
import { isAddress, pageAt, wordsOf } from './webpage.ts';
import { Web } from './mcp-web.ts';
import { FOLDER_NOTE, sourcedText } from './folder.ts';
import { about as aboutFolder, moreIn, notIn, readIn, ROUTER_PARTS, sendsIn, SITE_PARTS } from './folders.ts';
import { textIn } from './plain.ts';
import { without, type Compared } from './versions.ts';
import { offGpuNote, servedByServer, servedInitNote } from './provider/served.ts';
import { CACHE_REPORTING, draftConfig, draftWallet, holderTiersNote, holdersFirstNote, holdersFirstUntilIn, keepPlaceNote, holdersOnlyInitNote, holdersOnlyModels, slotsNote, SOLANA_WALLET, walletNote, findUpstream, isEmbeddingModel, isImageModel, isRerankModel, isSpeechModel, nextSteps, OLLAMA_NOTE } from './provider/init.ts';
import { carrierUrl, throughLine } from './provider/through.ts';
import { carryLines } from './provider/carry.ts';
import { privateModel, CLIENTS, codexProfile, contextFromRouter, instructions, routerNote, startRouter, USUAL_MODEL, type Client } from './connect.ts';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { homedir, totalmem, userInfo } from 'node:os';
import { pickModel, plan, planCommand, privateRefusal, readBill, renderBill, routerModels, RUNNABLE, taskName, type Runnable } from './run.ts';
import { paidRouter } from './router/paidby.ts';
import { askRouter, pictureFromRouter, Refused, pickSizes, privateNodes, renderReceipts, runAgent, type Listed } from './agent.ts';
import { stoodIn, whoIn, type Who } from './findprivate.ts';
import { agentKeeper, keeper, standsFor, type Keeper } from './kept.ts';
import { inOtherLetters, veil, type Hidden } from './veil.ts';
import { readSigned } from './signed.ts';
import { checked, isRecord, recorder, type Recorder } from './record.ts';
import { step, summary, timeOf, type Broken, type Found } from './recorded.ts';
import { SIGNED_MEANS, signatureOf, vouched, vouchLine, type Listed as ListedKey } from './signedtalk.ts';
import { keepTalk, openBook } from './talkfile.ts';
import { fromDevice, fromSomebody, linkIn, toDevice } from './moving.ts';
import { along, canKeep, keep as keepNotes, notesFile, notesTo, ownNotes, pastMost, textIn as notesAsWritten } from './ownnotes.ts';
import { joined, MOST_NOTES, NOTE_CHARS, tidy, withNotes, type Note } from './notes.ts';
import { findPrivate } from './findprivate.ts';
import { called, walletKeysIn } from './walletkey.ts';
import { dayOf, type Heard, type Talk, type Turn as TalkTurn } from './talk.ts';
import { ANSWER_TOKENS, askSite, deskAt, forTerminal, inWords, noOther, plain, SiteSaid, type Turn } from './ask.ts';
import { listedOn, offersOf } from './site.ts';
import { lanReport, byTrust, doctor, newer, peerCheck, peersReport, peersSummary, relayChoices, relayChoicesJson, render, lanJson, watchEvery, watchHead } from './doctor.ts';
import { traveled, traveledLine, weightsSpend, weightsSpendLine, privateJobsLine, privateJobsSealedLine, tasksReport, noPrivateJobsLine, privateOnlySpendLine, privateSinceLine } from './spend.ts';
import { DESK_ANSWER_TOKENS, DESK_PORT, PER_PAYER, PER_VISITOR, originFrom, serveDesk, slipIn, startDesk } from './desk/desk.ts';
import { PAINTERS } from './desk/carry.ts';
import { Purse } from './x402.ts';
import { holdingAt } from './desk/holding.ts';
import { giftOf, KeyBook, KeyShelf, markOf, keyFrom, keyLine, keysAt, newKey, PACKS, signedFor, siteOf, type PaidKey } from './desk/key.ts';
import { allOf, answerIn, MOST_TURNS, SHOWN, standsAs } from './answerlink.ts';
import { toSend } from './sending.ts';
import { GIFTS } from './giftlink.ts';
import { inviteFor, inviteFrom, keepInvite, keptInvite, membersFrom } from './desk/invites.ts';
import { billLines, billsIn, checkBill, nodeOf, parseBillFile, readBill as readBillOf, totalOf, type BillFile, type BillLine } from './bill.ts';
import { paymentInsideStartLine, readsInside } from './router/payment-ask.ts';
import { privateTaskNames, privateTaskSince, readTaskBook } from './router/tasks.ts';
import { bills, firstOpenAnswers, firstOpenLine, firstWindowAnswers, firstWindowNodeLine, holderAskedLine, holderAskedNodeLine, holderAskedSpend, lanHeld, lanHeldSaved, heldGivenLine, heldOnly, heldOnlyLine, keptSlotAnswers, keptSlotAt, keptSlotAtLine, keptSlotLine, keptSlotNodeLine, placeResumedAnswers, placeResumedAt, placeResumedAtLine, placeResumedLine, placeResumedNodeLine, tiebreakAnswers, tiebreakNodeLine, roomierAnswers, roomierNodeLine, longerAnswers, longerNodeLine, holderLines, holderHeader, holderNoneLine, couldSave, couldSaveLine, holderNodeLines, holderNodeHeader, holderNodeNoneLine, rodeRelayLane, rodeRelayLaneLine, wentAhead, wentAheadAt, wentAheadAtLine, wentAheadLine, wentAheadNodeLine, heldOnlyNodeLine, heldSaved, heldSavedLine, lanEarnedSentence, paidInside, privateSpend, privateSpendLine, lanSpend, lanSpendLine, readTrips, rowsByKind, jobSealedLine, sealedReport, sealedTrips, skipNote, skipped, spendCsv, spentMonthLine, spentThisMonth, summarize, windowMs, readUnanswered, unansweredIn, unansweredNote, sealedByKey, sealedOfCell, sealedCsv } from './spend.ts';
import { bench, benchPrivate, median, renderBench, renderBenchPrivate, sealCost } from './bench.ts';
import { sealedEarnedLines, sealedHeld, sealedRows, sealingSince } from './provider/sealed-books.ts';
import { holderContextModelsNote, holderHoursModelsNote, holderListedModelsNote, holderLongerModelsNote, holderPriceModelsNote, holderWalletCapModelsNote, holderPriceProviderNote, quote, quoteKind, renderQuote, routerProvidersNote, routerQuoteNote } from './quote.ts';
import { checkHoldersFirstUntil, IMAGE_TOKENS, imageCount, kindPath, speechTokens, utcMinute, weightsLine, type ModelKind, type WeightsSeen } from './manifest.ts';
import { compare, renderCompare, comparePrivate, ownEnclave, renderComparePrivate } from './provider/compare.ts';
import { parseFirmware, parseSnpReport, verifySnp } from './tee/snp.ts';
import { LISTING_BYTES, nextStep, outsideTip, privateAddress, providerCheck, fundKeyLamports, fundKeyNote, TOKEN_ACCOUNT_BYTES, registerProblem, renderCheck, listingLine, listingState, releaseLine } from './provider/check.ts';
import { keptJson, keptStatusLine, nodeKept } from './provider/kept.ts';
import { consoleLine, consoleUrl, dayLine, holderHoursCountSentence, paidInsideLine, holdersFirstWindowSentence, kindsLine, monthLine, nextPayoutHint, nodeOffersSentence, payoutHint, readOwnDay, readOwnMonth, readOwnStatus } from './provider/console.ts';
import { checkHolderSlots, checkKeepPlaceSecs, checkSlots, slotsLine } from './provider/slots.ts';
import { beginsLine } from './provider/begins.ts';
import { noToolsLine, noToolsSentence } from './provider/tools.ts';
import { turnsAwayLine } from './provider/turns-away.ts';
import { modelThatFits, ollamaStart, ownComputer, PULL_QUESTION, pullAnswer, pullModel, pullOffer, pullShown } from './provider/pull.ts';
import { finishingLine, STOP_MS, stoppedLine } from './provider/stop.ts';
import { walletCapLine } from './provider/wallet-cap.ts';
import { AgentBook, parseAgentCaps, parseAgentModels, parseAgentRoutes, parseAgentWeights } from './router/agents.ts';
import { firstAnswerLine, unpaidLine } from './provider/firstanswer.ts';
import { checkPayouts, nextPayoutSentence, noticeLine, payoutFailedSentence, redeemLines, notifyUrl, paidOutLine, payoutCheckLines, payoutLines, payoutsCsv, readPayouts, walletLine } from './provider/payouts.ts';
import { booksByDay, booksByDayCsv, booksByDayLines, booksByMonth, readDays } from './provider/books.ts';
import { reachLine, enclaveReadLine } from './provider/reach.ts';
import { keepAwake, sleptLine } from './provider/awake.ts';
import { helpFor } from './help.ts';
import { headings, lookIn, manualOf, manualText, moreOn } from './manual.ts';
import { alreadyOn, answersHere, alwaysOff, alwaysOn, bringAlong, BY_COMPUTER, configOf, managerOf, nodeFolder, npxProgram, onLines, putBack, readService, releaseOf, serviceCommand, serviceEnv, serviceFile, trimLog, typedAs, whenTurnedOff, type Ran } from './provider/always.ts';
import { composeFile } from './provider/compose.ts';
import { reprice, renderReprice } from './provider/reprice.ts';
import { parseTdxQuote, tdxFmspc, tdxImage, tdxImageLines, verifyTdx } from './tee/tdx.ts';
import { auditEnclave, renderChecks } from './tee/audit.ts';
import { parseSources, sourcesLine } from './tee/source.ts';
import { isReportSha, keptHeader, parseKept, verifyKept, type KeptReport } from './router/reports.ts';
import { auditSealed, sealedAuditLines } from './router/sealed-audit.ts';
import { enclaveAnswersSentence, privateByModelSentence, privateFilesStatusSentence, sealedOnlyStatusSentence } from './provider/sealed-only.ts';
import { paymentInsideOnlyInitNote, paymentInsideOnlyStatusSentence } from './provider/payment-inside-only.ts';
import { enclaveKeySentence, heldKeySentence } from './provider/enclave-key.ts';
import { sealedPathStatusSentence } from './provider/sealed-path.ts';
import { keepList, pageOf, Relist, standing, SWITCHED, waitingLines } from './provider/relist.ts';
import { keyRestStatusSentence } from './provider/key-rest.ts';
import { parseSealWords, SEAL_SECRETS_LINE, sealWordsLine } from './router/secrets.ts';
import { acceptedLine, acceptImage, noneHeldLine, TRUST_FIRST_LINE } from './router/first-image.ts';
import { enclavesNoRouterLine, enclavesOldRouterLine, enclavesReport } from './router/enclaves.ts';
import { fetchCrls } from './tee/crl.ts';
import { torProxy, fetchNode, fetchPeer, nodeProxy, parseProxy, proxyAnswers, proxyDownLine, setNodeProxy } from './proxy.ts';
import { fetchWithTimeout } from './sse.ts';
import { fetchTcbInfo } from './tee/tcb.ts';
import { listGaps, readCrlFiles, readTcbFile } from './tee/lists-from-files.ts';
import { burnDue, fateOn, loadBook, splBurner } from './burn.ts';
import { snapshotWeights, weightsFiles, weightsRoot, weightsRootText } from './weights-root.ts';
import { jupQuote, jupiterSwapper } from './burn-jupiter.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback?: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const has = (name: string) => argv.includes(`--${name}`);
/** Where a node's wallet is, for the register step: the file the config names is on this computer, or the node knows
 * the wallet only by its address ("authority", or ORRERY_AUTHORITY in a container) and the file, if any, is elsewhere. */
const walletWhere = (cfg: { wallet?: string; authority?: string }) => {
  const here = !!cfg.wallet && existsSync(expand(cfg.wallet));
  const byAddress = !here && !!(cfg.authority || process.env.ORRERY_AUTHORITY);
  return { walletInConfig: here, ...(byAddress ? { walletAway: cfg.wallet ?? '' } : {}) };
};
/** The wallet a command uses: --wallet, then ORRERY_WALLET, then the one `orrery wallet new` made in the home folder. */
const walletFlag = () => flag('wallet', process.env.ORRERY_WALLET) ?? (existsSync(home('wallet.json')) ? home('wallet.json') : undefined);
const rpc = () => flag('rpc', process.env.ORRERY_RPC_URL ?? PUBLIC_RPC)!;
const mint = () => new PublicKey(flag('mint', process.env.ORRERY_SETTLE_MINT ?? USDC_MAINNET)!);
const dollars = (s: string) => BigInt(Math.round(Number(s) * 1e6));

const HELP = `${NAME} — peer-to-peer AI inference, settled on Solana

  First time?
  ${CLI} join                     your computer becomes a node: finds your model server, makes a wallet, lists the node on Solana (about 0.012 SOL, once) and starts it. Nothing to open on your router
      --name <name> --upstream <url> --public-url <https address, if it has one> --through <node that carries it> --wallet <keypair.json> --config <file, default ~/.orrery/provider.json>
      --paid-by <site>: that site pays for the listing, if it offers to (orrerynode.com/run says whether one does now)
      --carry: lend this node’s address to nodes that have none, kept in its settings; --carry off ends that
      --pictures [<url>]: ComfyUI or Stable Diffusion WebUI on this computer draws for the network too, paid by the picture. A chat model of yours reads each request first and turns down what must not be drawn
      --always-on: your computer keeps the node on by itself, after you close the window and after a restart (launchd on a Mac, systemd on Linux, Task Scheduler on Windows); --always-on off ends that
      --verbose: whole sentences in the window too, the way a log has them
  ${CLI} ask "<question>"         asks a model on the network and prints the answer: through your own router, or with no router, wallet or account when a site pays. Without a question it is a conversation, where /another asks another computer the same question
      --keep-names: the names, emails, phone numbers, addresses and account numbers in your question and in the file you pipe in stay on this computer. The node reads stand-ins such as Person A, and the answer is shown with the real ones back. It can miss a name: --look prints the words as they would go, and sends nothing
      an address beside the question is a page on the web that the question is about: this computer opens it, leaves out its menus and what it hides, and sends the words that are close to the question. The model never gets the address, and the site sees a visit and no question: ${CLI} ask "What do they do with my photos?" https://example.com/terms
      --was <file>  the version that came before: what was changed between the two is found on this computer, word by word and with no AI, and printed first. ${CLI} ask --look --was offer.pdf < offer-back.pdf prints it and sends nothing
      a contract in a pipe or a file (a lease, a job offer, a subscription's terms) first gets up to ten lines of it printed that people tend to read too late: what renews by itself, money to give back, what the other side decides alone. Found on this computer, with no AI: ${CLI} ask --look < lease.pdf prints them and sends nothing
      a bank or card statement (a CSV file) first gets the charges in it that come back printed, what went up, and what they come to in a year. With no question it asks what you could cancel and sends what it found on that and none of the lines: ${CLI} ask < statement.csv
      --statements <folder>  the same for all the files in a folder at once: the CSV files or the monthly PDFs a bank gives, of one account or of several. They are put together on this computer, and what a card was paid from the account is left out
      --folder <folder>  one question about everything in a folder: contracts, bills, letters, notes. The PDF, Word, email, text and CSV files in it and in the folders inside it are read and searched on this computer, and only the parts that are close to the question go, each file under a number. The answer names the files. --look prints what would go, and sends nothing: ${CLI} ask --folder ~/Documents/contracts "Which of these renew on their own?"
      --talk <file>    keeps the talk in a file on this computer and goes on with it the next time: the question goes back to the computer that heard the rest, with what was said. It is plain text, with the file you asked about in it and the real names. orrerynode.com/try saves and opens the same file. When that computer is off, --another lets another one read the talk and go on: ${CLI} ask --talk boss.txt "And what do I say on Monday?"
      --phone          with --talk: draws a code in the terminal to point a phone at, and the whole talk opens there and goes on. It is locked on this computer. The site named with --paid-by holds the box for up to ten minutes and has no key to it, because the key is in the link alone, and the link works once. The other way round, --talk takes the link that Continue on another device gives in a browser, and keeps the talk in a file here: ${CLI} ask --paid-by orrerynode.com --talk boss.txt --phone
      --link           the question and the answer as a link for somebody else, signed by the computer that gave it. They are in the link itself, made on this computer, and orrerynode.com, where it opens, gets none of it. Change a word and the page shows nothing. ${CLI} verify '<link>' checks one without the page. Your notes stay here. With --talk the whole talk is in it, up to ${MOST_TURNS} answers, and without a question it makes one of a talk you kept. With --keep-names it has the stand-ins and not the names: ${CLI} ask --paid-by orrerynode.com --link "Can you see the Great Wall from the Moon?"
      --each <folder>  the same question about every file in a folder, each file sealed and asked about on its own, and the answers in one table. --columns "vendor, date, total" names what to look for, --out invoices.csv is the table, and the same command goes on where it stopped. A number or a date that is not in its file is named in the last column. --scatter gives no computer's owner more of the folder than it has to: ${CLI} ask --each ~/invoices --columns "vendor, date, total" --out invoices.csv
      --budget <usd>  with --each and your own router: the most all of it may cost
      a lab report (the PDF of a blood test) first gets the results in it that are outside their range printed, with what each test measures. The tests, their numbers and ranges go with a question, and no other line of the report ever does: ${CLI} ask < results.pdf
      an itemized hospital bill first gets the charges worth asking the billing office about printed, with why. With no question it asks what to say to them. Only charges, codes and sums go, and no other line of the bill ever does: ${CLI} ask < bill.pdf
      --paid-by <site>: that site carries the question to a node and pays for the answer. It is sealed on this computer to the key in the node's listing on Solana, so the site cannot read it
      --invite <what the site's owner gave you>, for a site that answers only some people: once, it is kept in ~/.orrery/invites.json
      --holder <keypair.json>  for a site that answers the holders of a token: the wallet signs one line, which moves nothing, and gets the day's passes. They are kept in ~/.orrery/passes.json, and none says whose it is
      --key <key>              answers paid for in advance: one goes with each question, and the site cannot tell which key it is from. ${CLI} key buy makes one. ORRERY_KEY does the same, with --paid-by
      --pay <keypair.json>  for a site that charges: pays it in USDC on Solana with x402, one transfer for one answer and none when no answer comes. The wallet needs no SOL. --most <usd, default 0.05> is the most for one
      --effort <low, medium or high>  how long the model thinks before it answers: low is quicker and costs less, high is for what is hard. A model that cannot be told answers the way it always does
      --model <id> --private (your own router only: seal it to a verified enclave) --router <url> --json
      in a pipe, what is piped in goes after the question: git diff | ${CLI} ask "What could break here?"
      --tor or --proxy <url>: the site does not see your address either
  ${CLI} translate <file> --into <language>    a whole paper in another language: a PDF, a Word file, an email or text. The names, addresses and account numbers it finds stay on this computer, the parts of the paper go to the nodes side by side, each sealed, and when they are back every number, date and name is looked up again here, with no AI. What doesn't match is named by its paragraph
      --out letter.html  writes a page with the original and the translation beside each other. Any other name gets the translation as text
      --look           prints the words as they would go, and sends nothing
      --scatter        no computer's owner gets all of it: each part goes to the one who was sent the least of it so far, nobody gets more than half of the parts, and it says at the end who was sent the most. One model often has one owner: --model glm-5.4,qwen3.6-35b-a3b names two
      --budget <usd>   the most all of it may cost. --model <id>, --private (only to a verified enclave), --effort <low, medium or high, default low>
      --paid-by <site> with no wallet: that site pays, for a short paper: ${CLI} translate letter.pdf --into English --paid-by orrerynode.com
  ${CLI} draw "<what it should show>"    a picture, drawn by a node and kept in a file here. The words go there sealed and the picture comes back sealed. It goes through your own router and your wallet pays for that one picture
      --paid-by <site> with no wallet: that site pays, for three a day: ${CLI} draw --paid-by orrerynode.com "a paper boat on a flooded street at dawn"
      --key [<key>]    paid with answers of a key, and as many as it has: a picture takes several
      --out <file>     the name of the file, or a folder. A name ending in .png or .webp asks for that kind. Nothing is written over
      --shape <wide, square or tall, default wide>  or a ratio such as 3:2. --model <id>, --private (your own router only: seal it to a verified enclave), --router <url>, --json
  ${CLI} batch <requests.jsonl>    asks everything in a file of requests, the kind OpenAI's Batch API takes: one JSON object on each line, with a custom_id, a url and a body. It goes through your own router and your wallet pays for each answer. The answers land in requests.results.jsonl as they come, in the format that API gives back, and the same command goes on where the last one ended
      --model <id>     asks this model for all of them, whatever the file names
      --budget <usd>   the most this run may cost. --at-once <n, default 4> how many go at the same time
      --private        only to nodes in an enclave your router verified, and nowhere else
      --keep-names     the names, emails, phone numbers, addresses and account numbers stay on this computer: the nodes read stand-ins, and the answers have the real ones back
      --check          looks up every amount, date and quote of an answer in what was sent, and names the answers that need a second look
      --scatter        no computer's owner gets more than half of the file: each request goes to the one who was sent the least of it so far
      --out <file> --router <url> --json
  ${CLI} check <file…>            holds an answer from any AI against the file it is about: every quote, clause number, amount of money and date in it is looked up on this computer, with no AI and with nothing sent. Copy the answer first: pbpaste | ${CLI} check lease.pdf
      --answer <file>  the answer is in a file and not in a pipe
      --json   for a program. The exit code is 1 when something in the answer needs a second look, and 2 when a file could not be read
  ${CLI} notes                    what an AI should know about you, written down once: a line for each thing, in one file on this computer. A question to ${CLI} ask on its own takes along the few lines that have to do with it and says which. The computer that answers reads those and is not told who you are. --no-notes leaves them all here
      add "<line>" [--every]      one more line, such as "I rent an apartment in Texas"; with --every it goes with every question
      remove <number>             takes one out
      for "<question>"            which lines would go with that question. Sends nothing
      --phone --paid-by <site>    takes them to your phone by a code that works once, locked on this computer. The other way round, ${CLI} notes '<link>' brings the ones that a browser keeps on orrerynode.com/try
  ${CLI} verify <talk>            whether the answers in a talk kept with ask --talk, or saved on orrerynode.com/try, are still word for word what the computers signed, and whose key each signature is. The words are checked on this computer and the keys against the listings on Solana, so whoever gets the file from you needs nobody's word for it; exits 1 unless every answer, and the question over it, is what was signed: ${CLI} verify boss.txt
      <link>       the same for an answer somebody sent you as a link from orrerynode.com. It is in the link itself, so nothing is fetched, and it is printed when its signature holds
      <record>     the same for the file of ${CLI} router --record: every answer, the messages that went with it, and the commands an agent was told to run: ${CLI} verify agent.jsonl
      --line <n>   one answer of a record in full, by its line: grep -n "rm -rf" agent.jsonl finds it
      --rpc <url>  the Solana RPC to ask
      --json   for a program. The exit code is 1 when an answer is not what was signed or carries no signature, and 2 when the file could not be read
  ${CLI} dates <folder or file…>  the dates coming up in your papers, the nearest first: bills to pay, prices that change, and the last day to say no to a contract that renews on its own, counted from what it says. On this computer, with no AI and with nothing sent
      --calendar <file.ics>  writes them to a file your calendar opens, each with a reminder before it
      --json   for a program
  ${CLI} docs "<question>"        what this help and the README say to that, the closest first: ${CLI} docs "how do I set a daily cap". Both are the ones of the release you run, searched on this computer: no connection, no AI, and nobody learns what you are stuck on
      --json   for a program, or an agent that should not guess an option
  ${CLI} desk                     private AI for the visitors of your website: their browser seals each question to the node that answers, and your wallet pays. They need no wallet and no account, and what reaches your server is a box it cannot open
      --origin <website,…>  the websites whose pages may ask (its own page and ${CLI} ask --paid-by work without it)
      --members <name,…>  only these people may ask, each with an invite of their own and counted by name. ${CLI} desk invite <name…> --at <the desk's https address> prints the line to send each
      --holders <token>  the people who hold this token (its address on Solana) ask for free, so many questions a day, and nobody else does; with --charge everybody else pays. A wallet signs one line a day, which moves nothing, and each question then comes with a pass that says a holder is asking and not which one
      --holder-questions <share of the supply in percent:questions a day,…, default 0.01:20,0.1:50,1:100>
      --charge <usd>  whoever asks pays you that for an answer, in USDC on Solana with x402 (HTTP 402). Programs and terminals pay from a wallet, you pay the node out of it, and you still cannot read what was asked. Nothing is charged when no answer comes
      --burn <percent>  that much of every payment buys $OREY on the market and burns it, with your wallet. The desk's page lists each buy and burn
      --to-holders <percent>  that much of every payment goes to the people who hold $OREY, or the token named with --holders, in USDC from your wallet. They sign and claim nothing: once a day it is divided by what each wallet holds, and sent from ten cents
      --not-to <wallet,…>  wallets that take no part in that, like an exchange's or your team's. The desk's page names them
      --per-answer <usd, default 0.01> --per-day <usd, default 1> --per-visitor <questions an hour, default ${PER_VISITOR}>   the most it pays, for one answer and in a day (UTC), and for one visitor
      --longest-question <4, 16 or 64 KB, default 4> --longest-answer <tokens, default ${DESK_ANSWER_TOKENS}, or ${ANSWER_TOKENS} with a --per-answer under a cent>   what it carries and pays for. Models that could go past --per-answer with both are left out
      --at-once <n, default 1>   how many questions one node gets at the same time, each over a channel with its own deposit, where the node says it answers several
      --model <id,…>  the models it answers with, first choice first (default: any chat model within the price of one answer)
      --port <port, default ${DESK_PORT}> --host <address, default 127.0.0.1> --behind-proxy [header] (count visitors by the address your proxy adds to X-Forwarded-For, or writes in the header you name)
      --deposit <usd, default 0.50 a channel> --wallet <keypair.json> --refresh <seconds, default 60> (how often it reads the list of nodes from Solana again)
      on a server with no disk: put the wallet’s secret key in ORRERY_WALLET_KEY. The desk finds the channels it opened before on Solana, and listens on PORT when the server sets it (add --host 0.0.0.0)
      --prepaid   also sells answers in advance, as a key with 50, 250 or 1,000 of them at the price of --charge. It keeps in ~/.orrery/desk which keys were paid for and which answers were given, so it needs a disk that stays
      --pictures [<model,…>]   those keys draw too, with --prepaid. A picture takes as many answers of one as pay for it at --per-answer each, so it never costs you more than it brought. Without a list: ${PAINTERS.join(', ')}
  ${CLI} wallet new               makes a wallet file and says what to send it (skip this if you have a Solana keypair file)
  ${CLI} key buy <50, 250 or 1000> --at <site> --pay <keypair.json>   answers paid for in advance, as a key: one line to use like an API key, from a site that sells them. The key is made here and the site never sees it. It can tell that an answer was paid for, and not with which key
      then --key <key>, or ORRERY_KEY with --paid-by, for ${CLI} ask, router and mcp. --key alone takes the one kept on this computer
      --most <usd>   buys one that costs more than $0.05 an answer
  ${CLI} key give <5, 10 or 15>   takes that many answers off your key (--key <key> for one that is not kept here) and prints a link with them. Whoever has it asks with no account and no wallet: in a browser, or with --key '<the link>'
  ${CLI} key                      the keys kept on this computer, and how many answers each has left
  ${CLI} router                   uses that wallet; then point any OpenAI-compatible tool at http://127.0.0.1:${ROUTER_PORT}/v1
      --paid-by <site>: no wallet at all. That site carries each request, sealed on this computer to the node that answers, and pays for it. --model <id> sends every request to one model, --invite <code> is what its owner gave you, --holder <keypair.json> shows a site what you hold of its token, --key <key> (or ORRERY_KEY) uses answers paid for in advance, and --pay <keypair.json> --per-day <usd, default 1> pays a site that charges
  ${CLI} doctor                   reads the chain, the nodes, your wallet and your router, and says what is ready
  ${CLI} lan                      what your running router says of its own network: nodes heard there, routers met, what it took or refused, the near route (--json; --watch redraws it every 5 s, --every <s>)
  ${CLI} peers                    the P2P side of your running router: its peer routers, who signed and introduced them, which relay, and its own relay (--json; --watch redraws it every 5 s, --every <s>; --check <url[#key]> reads a router before you add it; --relays lists the peers' relays you can point --proxy at)
  (--wallet <file> on either picks another wallet, such as a Solana keypair file you already have)

  ${CLI} router                 run the router on http://127.0.0.1:${ROUTER_PORT}/v1
      --wallet <keypair.json>   wallet that opens channels (signs once per provider)
      --route <${ROUTES.join('|')}>   default route (per request: model suffix :cheap :fast :trusted :private :near)
      --deposit <usd>           deposit per new channel (default 2)
      --daily-cap <usd>         stop spending after this much per day (default 5)
      --at-once <n>             ask one node up to this many questions at the same time, for agents that work side by side (default 1, at most 16). Each goes over a channel with its own deposit, opened when it is needed, to nodes that say they answer several at once (env ORRERY_AT_ONCE)
      --max-price <in/out>      never route above this price, dollars per million tokens, e.g. 0.50/1.50 (per request: x-orrery-max-price)
      --max-cost <usd>          a dollar budget for each request, e.g. 0.002 (per request: x-orrery-max-cost)
      --agent-cap <name=usd,…>  a spending limit per UTC day for each named agent, e.g. researcher=0.50,coder=2 (an agent names itself with x-orrery-agent or the key agent/<name>)
      --agent-models <name=m|m,…>  the models each named agent may use, e.g. coder=qwen3-coder-30b|deepseek-v3; others are refused (env ORRERY_AGENT_MODELS)
      --agent-route <name=route,…>  the route each named agent's requests go by, whatever they ask, e.g. inbox=private,coder=cheap (env ORRERY_AGENT_ROUTES)
      --agent-weights <name=original|open,…>  the builds each named agent may be answered by, as if its requests ended in :original or :open, e.g. auditor=original (env ORRERY_AGENT_WEIGHTS)
      --private-only            seal every request to a verified enclave or refuse it; no suffix or header can turn it off. /v1/models then lists only the models such an enclave serves (?private_only=0 for all)
      --payment-inside          send every request only to a node that reads the channel and the voucher inside the seal, or refuse it; no header can turn it off (env ORRERY_PAYMENT_INSIDE=1)
      --seal-secrets            a request whose text carries what looks like an API key, an access token, a private key or the recovery phrase of a wallet goes sealed to a verified enclave, or is not sent (env ORRERY_SEAL_SECRETS=1)
      --seal-words <file>       the same for your own list: one term a line (a codename, a client, /pattern/), # for a comment (env ORRERY_SEAL_WORDS)
      --patience <seconds>      how long a request waits and asks again when no node can be reached (default 8, 0 fails at once)
      --frame-ms <ms>           sealed answers come back one 4 KiB frame per beat, so their tokens do not show on the wire (default 100, 0 off)
      --peer <url,…>            other routers whose notes on nodes (up, answered) this one reads and shows beside its own; url#<key> pins a peer to the router key that must sign them (env ORRERY_PEERS)
      --peers-file <path>       the same, one peer a line (# for notes), read again on every refresh: edit it to add or drop a peer without a restart (env ORRERY_PEERS_FILE)
      --trust-peers             for a node this router has not used yet, start from what its peers saw it answer; its own record takes over after the first request
      --share-notes             serve this router's own notes on nodes at /orrery/notes for other routers (no wallet, channels or spending in them), and at /orrery/peers the routers it reads whose notes it could check
      --meet-peers              also read the routers your peers read (their /orrery/peers, up to 8), each pinned to the key your peer saw sign their notes
      --meet-max <n>            how many routers --meet-peers may add (8; 0 to 32)
      --lan-announce host:port  with --share-notes, say where this router's notes are on its network every 15 s, signed with its key, to another router's --lan-listen or the network's broadcast address; several, comma separated, where the network drops broadcasts (--lan-url for the address to give)
      --lan-peers               with --lan-listen, read the routers heard on this network as peers, each pinned to the key that signed what it said (counted like a router met through a peer; up to --meet-max)
      --lan-share-holders       with --lan-announce, share what this router hears on its network only with routers whose wallet holds $OREY (0.01% of the supply, shown with the wallet's signature)
      --local <url>             answer from the model server on this computer first, like http://127.0.0.1:11434/v1: a chat request for a model it lists goes there, with no channel, payment or seal, and never leaves; every other model goes to the network (env ORRERY_LOCAL)
      --local-up-to <tokens>    with --local: a chat request past this many tokens (prompt and max_tokens) goes to the network when a node serves its model, so a long one does not land on a small model at home (env ORRERY_LOCAL_UP_TO)
      --record <file>           keep every chat answer in a file of yours: the messages that went along, the words, the tools it had run, what it cost and the signature of the computer that gave it (nodes sign from 1.23.0). In plain text, on this computer only. ${CLI} verify <file> checks all of it. What --local answers is not in it (env ORRERY_RECORD)
      --keep none               write nothing about requests to disk: no log of answers, prices or tasks, no count of what each node was sent; spend, task budgets and agent caps count in memory until the router stops, and channels are still kept (env ORRERY_KEEP=none)
      --keep-days <n>           delete answers, unanswered requests and hardware reports older than n days from this computer, at start and every hour (env ORRERY_KEEP_DAYS)
      --lan-first               with --lan-listen, ask a node reached on this network first for every model it serves, then the route's order (the privacy and burn routes still ask only the nodes that qualify)
      --lan-only                with --lan-listen, send requests only to nodes reached on this network; a model none of them serves is refused (503 lan_only), never sent elsewhere (the router still reads the chain and checks the nodes it lists; per request: x-orrery-lan-only: 1)
      --lan-models              with --lan-listen, list <model>:lan in /v1/models for each model a node on this network serves, so a client that picks models from that list can keep a request in the building
      --holder-models           list <model>:holder in /v1/models for each model where your wallet gets its $OREY holder price, priced at it, so a client that picks models from that list can ask only those nodes
      --weights-models          list <model>:original in /v1/models for each chat model a node states the original weights of (and <model>:open where a node states a derived build, and <model>:root-<hex> where two or more nodes state one files root), priced at those nodes, so a client that picks models from that list can choose the build
      --private-models          list <model>:private in /v1/models for each chat model a node in an enclave this router verified serves, priced at those nodes, so a client that picks models from that list (an editor's model menu, a chat app) can pick private inference: every request to that name goes sealed to a verified enclave or is refused (env ORRERY_PRIVATE_MODELS=1)
      --holder-only             ask only the nodes that give your wallet its $OREY holder price for every request, as if each named <model>:holder (env ORRERY_HOLDER_ONLY=1); a request with x-orrery-holder-only: 0 goes past it
      --keep-place              ask busy nodes to keep your place between the steps of a job on every request, as if each said x-orrery-keep-place: 1 (env ORRERY_KEEP_PLACE=1), for apps and agents that can only be pointed at the router; a request with x-orrery-keep-place: 0 goes without
      --lan-listen [[host:]port]  listen (UDP; 7373 on every interface when no port is given, env ORRERY_LAN_LISTEN) for nodes on this network saying where they are (their --lan-announce): a node whose listing's node key signs it gets its requests there, directly, never through --proxy or a relay, and a listing heard this way is read on chain even when the RPC leaves it out 
      --relay <port>            open a relay on this port: other routers reach the listed nodes through it (their --proxy http://<this computer>:<port>), so nodes see this computer and not them; only listed nodes, never this router's own API (--relay-host to pick the interface, --relay-per-client <n> for how many connections one address may have open through it at once, 16; --relay-peers-only to carry traffic only for your peer routers, --relay-holders-only to carry only routers that hold $OREY; --relay-max-mb <n> to stop taking new connections once it has carried that much in a day; --proxy-via-peers to send your own requests to nodes through the least busy relay your signed peers offer; add --spread-relays to spread the nodes over all of them, each node always through the same one)
      --tor [port]              reach nodes and the Solana RPC through the Tor running on this computer (orrery provider start --tor: the node's own RPC requests too) (its SOCKS port, 9050 unless given; names are resolved by Tor too)
      --proxy <url>             reach nodes and the Solana RPC through this proxy (http://host:port or socks5://host:port), so they see its address and not yours; no direct fallback (env ORRERY_PROXY)
      --min-reputation <0-1>    auto route ignores providers below this (default 0.2)
      --newcomers <n>           one new conversation in n goes first to a node in its first week that costs no more than
                                the route's pick; it opens at most one $0.50 channel a day for that (default 10, 0 for none)
      --alias <from=to,...>     answer other model names with a network model, e.g. 'claude-*=llama-3.3-70b'
      --enclave-images <hex,...> only seal prompts to enclaves that booted one of these images (or ORRERY_ENCLAVE_IMAGES)
      --enclave-sources <owner/name,...> only seal prompts to enclaves whose image GitHub built from one of these public repositories (or ORRERY_ENCLAVE_SOURCES)
      --any-enclave-image       also seal to an enclave whose image nobody accounts for: real hardware, no public build record, and not named with --enclave-images (refused by default) (env ORRERY_ANY_ENCLAVE_IMAGE=1)
      --trust-first-image       hold each enclave to the image it first showed this router: a node that lists another gets no sealed request until orrery enclaves --accept (env ORRERY_TRUST_FIRST_IMAGE=1)
      --min-firmware <b.t.s.m>  refuse AMD enclaves below this firmware level, e.g. 3.0.8.115 (env ORRERY_SNP_MIN_FIRMWARE)
      --allow-outdated          accept Intel enclaves that Intel lists as out of date (refused by default)
      --full-check              seal only to enclaves whose every check ran: refuse one whose revocation or Intel patch level could not be checked because the chip maker's list could not be read (passed and named by default) (env ORRERY_FULL_CHECK=1)
      --word-by-word            take an answer from an enclave behind a node as it is written: sooner, and the node then sees how long each piece of it is, which is enough to guess at the text (by default it comes in one piece, and the node learns only its whole length) (env ORRERY_WORD_BY_WORD=1)
      --allow-dev-enclaves      accept software attestation (local testing only)
  ${CLI} mcp [--near] [--private] an MCP server on stdio for agents, in front of your running router; --near (or ORRERY_NEAR=1) sends every call by the near route (a node on your network first) unless its model names a route; --private (or ORRERY_PRIVATE=1) sends every call sealed to an enclave your router verified, or refuses it with nothing sent
      --router <url>            the router to use (default http://127.0.0.1:${ROUTER_PORT})
      --agent <name>            name every call with this agent, for the router's --agent-cap limits (env ORRERY_AGENT)
      --files <folder>          the agent may put a file of this folder into a question without reading it: this computer reads it, the model that answers gets it, and the agent sees the answer. Names that start with a dot are left out
      --web [<host>,...]        the agent may name a web page to ask about: this computer opens it, the model that answers gets its words without its address, and the agent sees the answer. Pages on this computer and in its own network are refused. With hosts, only those are opened, wherever they are
      --notes                   the lines of ${CLI} notes that have to do with an agent's question go into it, and so do the ones for every question, unless it is about a file or a page. The agent is told how many and is not shown them, though an answer can tell something of what they say
      --keep-names              the names, emails, phone, address and account numbers in those files and in the agent's words stay on this computer. The model reads stand-ins such as Person A, and so does the agent. With --files it also gets a save tool, which writes a new file there with the real ones put back. It can miss a name
      --paid-by <site>          no wallet and no router: that site carries each question, sealed on this computer to the node that answers, and pays for it. --model, --invite, --holder <keypair.json>, --key <key> and --pay <keypair.json> work as they do for ${CLI} router --paid-by
  ${CLI} connect <${CLIENTS.join('|')}>   the settings a client needs to use your router
      --model <id>              network model to use (default gpt-oss-120b)   --router <url>
      --agent <name>            settings that make every request as this agent, for the router's --agent-cap
      --private                 name the model with :private, so every request the client sends goes sealed to an enclave your router verified, or is refused (with no --model, one a verified enclave serves); for mcp, the command starts orrery mcp --private
      --write                   codex only: write $CODEX_HOME/orrery.config.toml (your config.toml is left alone)
  ${CLI} run claude [--private] [--budget <usd>] [--task <name>] [--model <id>] [-- <its own arguments>]   start Claude Code on your router as one job, and print the job's bill when it exits; --private sends every request of it sealed to an enclave the router verified, or refuses it
  ${CLI} run [--private] [--budget <usd>] [--task <name>] -- <any command>   the same for any tool that reads OPENAI_BASE_URL or ANTHROPIC_BASE_URL: the job and its budget ride in the API key (orrery/<task>/<budget>, ending /private with --private)
  ${CLI} agent "<job>" [--private] [--enclave-image <hex>] [--one-enclave] [--budget <usd>] [--task <name>] [--small <model>] [--big <model>] [--json]   hand the network a job: a model plans it in steps, each step is bought from a small or a big model through your router, and every step comes back with its receipt (node, model, weights, price, and the node it took over from if one dropped); --private keeps every step on nodes in an enclave your router checks, and each receipt names it; --enclave-image keeps the plan and every step on enclaves that booted that image (as a sealed answer’s receipt names it, several as a comma list) and stops the job if a step comes back from another image; --one-enclave keeps every step on the one enclave that answered the plan, by the key its receipt names, and stops the job if a step comes back from another key
  ${CLI} bench <model> [--n 3] [--private] [--json]   ask every provider of a model a few short questions through your router (paid) and compare; --private asks each node in an enclave the same both sealed and plain, and shows what sealing adds
  ${CLI} spend [--since 24h|7d|30d] [--by model|provider|task|agent|kind|network|weights|root|day] [--csv|--json] [--holder] [--task <name>] [--private]   what your router paid, from its own log of answers, and what part went to an enclave; --private, the answers of the jobs kept private alone; by agent, each agent's bill; by network, what nodes on your own network answered against everyone else; by weights, which weights gave each answer as its node states them; by day, your books
  ${CLI} bill [--channel <address>] [--desk] [--json]   your bill against Solana: every answer your router paid for goes into one hash, the program keeps that hash when a node cashes, and this makes it again from your own lines and says whether they are the same; --desk, the bill of a desk on this computer
  ${CLI} bill --out <file>   the same lines as a file for whoever has to check what was spent: models, token counts and prices, no question and no answer
  ${CLI} bill --check <file>   checks such a file against Solana, with no wallet and no router; exits 1 when a line was changed
  ${CLI} sealed [--task <name>] [--since 30d] [--json]   every private answer your router paid for, or one job's: the enclave it verified, the image, the verdict
  ${CLI} sealed --verify [--task <name>] [--since 30d] [--offline] [--allow-dev] [--json]   every hardware report those answers were sealed under, checked again from the file your router kept, with the answers each covers; exits 1 when one does not check out
  ${CLI} enclaves [--router <url>] [--json] [--watch [--every <s>]] [--accept <address>]   every node on your running router's map that claims an enclave, as its own check came out: verified or refused and why, the image it booted, the models a :private prompt reaches there; --watch draws it again every 5 s, so a refusal, the wait for a recheck and a claim running out show as they happen; --accept trusts the new image of a node --trust-first-image holds to another
  ${CLI} tasks [--private] [--json]   the jobs in your router's book, newest first: spent of each budget, what is left, answers and how many went sealed to an enclave it verified, with the private ones marked and counted and the enclave images a pinned job is held to; --private lists those alone
  ${CLI} holder-check [--app <name>] [--min <percent>] [--json]   the check an app on Orrery uses to open features to $OREY holders, tried with your wallet against your running router
  ${CLI} doctor [--wallet <keypair.json> | --address <pubkey>] [--json]   check the RPC, the program, every listing, a wallet and the router (reads only)
  ${CLI} models [--chain]        every model on the network, cheapest price, provider count; with a router running here it asks the router (nothing read from the chain) and marks where your $OREY gets its holder price
  ${CLI} withdraw --to <address> [--amount 12.5] [--token usdc|orey] [--yes]   send what your node earned, or an amount of it, from its wallet to one of yours; the node’s own key pays the fee when the wallet has no SOL. It asks before it sends
      --config <file, default ~/.orrery/provider.json> --wallet <keypair.json>
  ${CLI} leave [--yes]   take your node off the network: its listing closes, it finishes its answers, what is signed to it is paid to its wallet, and it no longer starts by itself. Nothing on the computer is deleted, and ${CLI} join brings it back
      --config <file, default ~/.orrery/provider.json> --wallet <keypair.json>
  ${CLI} wallet new [--out <file>]   a new wallet file (default ~/.orrery/wallet.json) and what to send it; ${CLI} wallet address prints a wallet's address
  ${CLI} quote <model> [--in 2000 | --prompt "..." | --text "..."] [--out 500 | --images 1] [--cached 0.8] [--json] [--chain]   what one request costs at every provider, from prices on chain, and with :private (--text: speech, --images: pictures; nothing is sent or paid). With a router running here it asks the router: nothing read from the chain, and your $OREY holder price beside the list price
  ${CLI} enclave verify --node <listing> | --report <file> --vcek <file> | --quote <file> | --kept <file>   audit a private node, or check an AMD SEV-SNP report, an Intel TDX quote or a report your router kept behind sealed answers (~/.orrery/router/reports), here, against the chip maker’s roots; --full-check fails unless every check ran; --crl <file,...> and --tcb <file> check revocation and Intel’s patch level with the lists saved on a machine that was online, so --offline still runs every check
  ${CLI} providers [--chain]     every listed provider, what the chain says about it, and whether its model server answers; with a router running here it asks the router (nothing read from the chain, no node asked) and marks where your $OREY gets its holder price
  ${CLI} channels [--wallet <keypair.json> | --address <pubkey>]   your router's channels and what the chain says about each, plus any it has no record of
  ${CLI} close <channel> --wallet <keypair.json>            start closing (the provider keeps a grace period)
  ${CLI} close <channel> --wallet <keypair.json> --finish   after the grace period: the rest comes back to you
  ${CLI} provider init [--notify <webhook url>|--notify-env <VAR>] [--no-holder-prices] [--slots <n> [--holder-slots <m>] [--keep-place <secs>]] [--holders-first <hours>] [--holders-only <model,...>] [--payment-inside-only]   find a local model server (Ollama, vLLM, llama.cpp, LM Studio, SGLang) and write provider.json; a webhook gets each payout as it lands
      --upstream <url> --name <name> --public-url <url> --port <port, default ${PROVIDER_PORT}> --pictures [<url>] --out <file> --force
  ${CLI} provider weights <folder> [--root <root>] [--json]   one root for all the files a model is served from, for "root" in its weights; anyone with the same files gets the same root
  ${CLI} provider burn    --config provider.json [--yes]   what your burn pledge owes now; with --yes, buy the network token with it and burn it
  ${CLI} provider check   --config provider.json [--json]   is this node ready to earn: model server, public address, listing, fee money, enclave, pledge
  ${CLI} provider start   --config provider.json [--knows <listing,…>]   --knows names other nodes' listings at /orrery/known (nodes you vouch for); --knows-file <path> adds one a line (# for notes), read again at every request
  ${CLI} provider init    --through <address of a node that carries others>   for a computer nothing outside can reach: no port to open, no domain, no certificate. The node dials out and is reached through the other one, which sees sizes and times, not words
  ${CLI} provider start   --config provider.json [--carry]   --carry lends this node's address to nodes that have none ("carry" in provider.json: true, or { "nodes": 16, "gbPerDay": 5 })
  ${CLI} provider start   --config provider.json [--lan-announce host:port [--lan-url <url>]]   --lan-announce says where this node is on its network every 15 s, signed with the node key, to a router's --lan-listen, several comma separated (or the network's broadcast address, x.x.x.255:7373), so routers there reach it directly
  ${CLI} provider compose --config provider.json [--out docker-compose.yml] [--print]   a docker-compose file that runs this node in a container
  ${CLI} provider console --config provider.json   the address of this node's console, with its key (on this computer only)
  ${CLI} provider status  --config provider.json [--json]   what the console shows, in this terminal: answers, signed, redeemed, waiting, fee SOL
  ${CLI} provider register --config provider.json [--wallet <keypair.json>] [--fund-key [sol]] [--private-address]   list or update on chain; --fund-key also sends the node’s key fee money
  ${CLI} provider attest  --config provider.json   post the enclave claim (node key signs)
  ${CLI} provider redeem  --config provider.json   redeem every channel now
  ${CLI} provider earnings --config provider.json [--since 24h] [--by model|channel|kind|network|sealed|day|month] [--csv|--json] [--holder]   what this node billed, from its own log; by sealed, what came sealed to its enclave key against the rest; by network, what routers on its own network were billed at its address there against the rest; by day or month, what each billed and paid out
  ${CLI} provider vouchers --config provider.json [--json]   every voucher this node holds, checked against its channel on chain the way the program checks a redeem
  ${CLI} provider payouts --config provider.json [--last 5] [--json|--csv]   each payout this node kept, checked against what the chain says reached your wallet
  ${CLI} provider price  --config provider.json [--beat 5] [--floor <in/out>] [--write]   undercut the cheapest other listing by a margin, never below your floor
  ${CLI} provider compare --config provider.json [--private] [--json]   your prices next to every other listing of the same models; --private, next to the nodes a :private request can go to (enclave verified here), and whether yours passes

  --rpc <url>   Solana RPC (or ORRERY_RPC_URL)     --mint <address>  settlement mint (default USDC)
  --version     which release this is (orrery-node 1.x)
`;

/** Told to stop (Ctrl-C, or a service or a container being replaced), a command finishes what it owes before it goes. Asked
 * again a moment later, it stops at once. (A launcher such as npx passes the same signal on, so one that arrives within a
 * second of the first is the first.) */
function onStop(finish: () => Promise<void>) {
  let stopping = 0;
  const stop = () => {
    if (stopping && Date.now() - stopping > 1_000) process.exit(130);
    if (stopping) return;
    stopping = Date.now();
    void finish().catch(() => undefined).then(() => process.exit(0));
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, stop);
  turnedOff = stop;
}
/** What a node that Windows keeps on does when that is turned off: before it has anything to finish, it just goes. */
let turnedOff: () => void = () => process.exit(0);

/** The invite to a site that answers only some people: typed with --invite, or kept from the time it was. `took` keeps a
 * typed one, once the site has. */
const inviteTo = (site: URL) => {
  const at = home('invites.json'), typed = has('invite') ? inviteFrom(flag('invite')) : undefined, invite = typed ?? keptInvite(at, site.host);
  return { with: invite ? { invite } : {}, took: () => { try { if (typed) keepInvite(at, site.host, typed); } catch { /* it is typed again next time */ } } };
};

/** The passes to a site that answers the holders of a token: kept from earlier today, or new ones for the wallet named with
 * --holder. */
const holdingTo = (site: URL) => holdingAt(site, has('holder') ? loadKeypair(expand(flag('holder') ?? '')) : null, fetchPeer, home('passes.json'));

const keysHere = () => new KeyShelf(home('keys.json'));
/** The keys kept here. A line that is none is passed over, so it does not keep the others from being used. */
const keptKeys = (shelf: KeyShelf) => Object.values(shelf.all()).flatMap((k) => { try { return [{ ...k, key: keyFrom(k.line) }]; } catch { return []; } }).sort((a, b) => a.at.localeCompare(b.at));
/** The key of somebody who paid in advance: typed after --key, the one kept on this computer when nothing is, or the one in
 * ORRERY_KEY when a site is named. */
function keyTyped(): PaidKey | null {
  const typed = flag('key'), at = has('paid-by') ? deskAt(flag('paid-by')).host : null;
  if (!has('key')) return at && process.env.ORRERY_KEY?.trim() ? keyFrom(process.env.ORRERY_KEY, 'ORRERY_KEY') : null;
  if (typed && !typed.startsWith('--')) return keyFrom(typed);
  const kept = keptKeys(keysHere()).filter((k) => (!at || k.key.host === at) && k.passes?.length);
  if (!kept.length) throw new Error(`no key with answers left is kept on this computer${at ? ` for ${at}` : ''}. ${CLI} key buy 50 --at ${at ?? '<site>'} --pay <keypair.json> makes one`);
  return kept[0].key;
}
/** The answers somebody paid this site for in advance, one of which goes with each question. */
function bookTo(site: URL): KeyBook | null {
  const key = keyTyped();
  if (!key) return null;
  if (key.host !== site.host) throw new Error(`this key is for ${key.host}, and not for ${site.host}`);
  for (const o of ['pay', 'holder', 'invite']) if (has(o)) throw new Error(`a key was paid for already, so --${o} does not go with it`);
  return new KeyBook(key, site, fetchPeer, keysHere());
}
const answersOf = (n: number) => `${n.toLocaleString('en-US')} answer${n === 1 ? '' : 's'}`;

/** `orrery key give`: some answers of a key as a link, for somebody who has none. */
async function giveAway(): Promise<void> {
  const n = Number(argv[2]), json = has('json');
  if (!GIFTS.some((g) => g === n)) throw new Error(`a gift has 5, 10 or 15 answers: ${CLI} key give 5`);
  if (!has('key')) argv.push('--key');
  const key = keyTyped()!;
  if (key.gift) throw new Error('this is a gift already: send its link on');
  const book = new KeyBook(key, deskAt(siteOf(key)), fetchPeer, keysHere());
  if (book.left() === null) await book.renew();
  const link = keyLine(giftOf(book.give(n), key.host)), left = book.left()!, web = key.host === 'orrerynode.com';
  if (json) return console.log(JSON.stringify({ link, answers: n, at: key.host, left }));
  process.stderr.write(`${answersOf(n)} for somebody else. ${left.toLocaleString('en-US')} stay on your key.\n\n`);
  console.log(link);
  process.stderr.write(`
Copy it before you close this window: this computer does not have these answers any more.
Whoever opens it asks in private, with no account and no wallet${web ? '. In a terminal' : ', in a terminal'}:

  ${CLI} ask --key '<the link>' "What is a payment channel?"

Each answer works once, for whoever has the link and asks first. It says nothing about your key.
`);
}

/** `orrery key`: the ones kept here. `orrery key buy`: a new one. */
async function keys() {
  const shelf = keysHere(), json = has('json'), sub = argv[1];
  if (sub === 'give') return giveAway();
  if (sub !== 'buy') {
    if (sub && !sub.startsWith('--')) throw new Error(`${CLI} key lists the keys kept on this computer, ${CLI} key buy <50, 250 or 1000> --at <site> --pay <keypair.json> buys one, and ${CLI} key give <5, 10 or 15> puts some of its answers into a link`);
    const all = keptKeys(shelf);
    if (json) return console.log(JSON.stringify(all.map((k) => ({ at: k.key.host, answers: k.key.answers, left: k.passes?.length ?? null, bought: k.at, key: k.line })), null, 2));
    if (!all.length) return console.log(`no keys on this computer. ${CLI} key buy 50 --at <site> --pay <keypair.json> buys 50 answers`);
    return console.log(all.map((k) => `${k.key.host}  ${k.passes ? `${k.passes.length.toLocaleString('en-US')} of ${answersOf(k.key.answers)} left` : 'not paid for yet, or its payment is on its way'}  since ${k.at.slice(0, 10)}\n  ${k.key.gift ? 'a gift' : k.line}`).join('\n'));
  }
  const again = has('key') ? keyFrom(flag('key')) : null;
  if (again?.gift) throw new Error(`a gift was paid for by whoever gave it. ${CLI} ask --key '<the link>' "<your question>" uses it`);
  const answers = again?.answers ?? Number(argv[2]?.replace(/,/g, ''));
  if (!PACKS.includes(answers)) throw new Error(`a key has 50, 250 or 1,000 answers: ${CLI} key buy 50 --at <site> --pay <keypair.json>`);
  if (!again && !has('at')) throw new Error(`name the site that sells it: ${CLI} key buy ${answers} --at <site> --pay <keypair.json>`);
  const site = deskAt(again ? siteOf(again) : flag('at')), said = await keysAt(site, fetchPeer);
  if (!said) throw new Error(`${site.host} does not sell answers in advance`);
  const pack = said.packs.find((p) => p.answers === answers), file = flag('pay');
  if (!pack) throw new Error(`${site.host} sells keys with ${said.packs.map((p) => `${answersOf(p.answers)} for $${p.usd}`).join(', ')}`);
  const units = BigInt(Math.round(Number(pack.usd) * 1e6)), most = has('most') ? Number(flag('most')) : answers * 0.05;
  if (!(most > 0)) throw new Error('--most is a number of dollars above 0');
  if (Number(pack.usd) > most) throw new Error(`${answersOf(answers)} cost $${pack.usd} at ${site.host}, more than the $${most} you allow. --most ${pack.usd} buys them all the same`);
  if (!again && (!file || file.startsWith('--') || !existsSync(expand(file)))) throw new Error(`--pay takes the key file of the wallet that pays, and ${file && !file.startsWith('--') ? `there is none at ${file}` : 'none was named'}. ${CLI} wallet new makes one`);
  const conn = rpcConnection(rpc()), wallet = file && !file.startsWith('--') ? loadKeypair(expand(file)) : null;
  const pay = wallet ? new Purse({ wallet, mint: mint(), most: units, blockhash: async () => (await conn.getLatestBlockhash('confirmed')).blockhash }).forOne() : undefined;
  const key = again ?? newKey(site.host, answers), line = keyLine(key), at = shelf.get(key)?.at ?? new Date().toISOString();
  // The line names its site and nothing else, and is all there is to go by later.
  const finds = (() => { try { return deskAt(siteOf(keyFrom(line))).href; } catch { return null; } })();
  if (finds !== site.href) throw new Error(`a key says where it is good for with a name alone, and ${site.host} takes questions at ${site.href}, which that name does not lead to. Nothing was bought`);
  // Kept before it is paid for: whatever happens on the way, the line that was bought is not lost.
  if (!again && !shelf.keep(key, { line, at, passes: null })) throw new Error(`${home('keys.json')} cannot be written, and a key is written down before it is paid for. Nothing was bought`);
  if (!json) process.stderr.write(again ? `asking ${site.host} for the ${answersOf(answers)} of this key\n` : `buying ${answersOf(answers)} from ${site.host} for $${pack.usd}, paid by ${wallet!.publicKey.toBase58()}\n`);
  let got: Awaited<ReturnType<typeof signedFor>>;
  try {
    got = await signedFor(key, site, said, fetchPeer, pay);
  } catch (e) {
    if (!again && !pay?.signed()) try { shelf.drop(key); } catch { /* a key that was never paid for stays in the list */ }
    throw new Error(`${(e as Error).message}${pay?.signed() ? `\nThe key is kept on this computer. When the payment has arrived, this gets its answers and pays nothing more:\n  ${CLI} key buy --key ${line}` : ''}`);
  }
  const written = shelf.keep(key, { line, at, passes: got.passes, ...(again && !got.charged ? { step: 1 } : {}) });
  if (!written) process.stderr.write(`${home('keys.json')} cannot be written any more, so keep the line below somewhere else: it is all you need\n`);
  if (json) return console.log(JSON.stringify({ key: line, at: site.host, answers, signedWith: markOf(said), ...(got.charged ? { paid: got.charged.usd, transaction: got.charged.transaction } : {}) }));
  process.stderr.write(`${got.charged ? `paid $${got.charged.usd} (${got.charged.transaction})\n` : ''}\nYour key:\n`);
  console.log(line);
  process.stderr.write(`
Keep it like a password: whoever has this line can use its answers. ${site.host} never sees it.
It signed your answers with ${markOf(said)}, the same for everybody who buys there. If somebody else got another one, the site can tell the two of you apart.

  ${CLI} ask --key ${line.slice(0, 14)}\u2026 "What is a payment channel?"
  ${CLI} router --key ${line.slice(0, 14)}\u2026     # an API on this computer for the tools you have

On a server, put it in ORRERY_KEY and run ${CLI} router --paid-by ${site.host}
`);
}

/** The site named with --paid-by, as the options typed with it say: the invite to it, the one model, the wallet that pays it
 * when it charges. `router` is what seals on this computer for whatever asks there. */
async function siteThatPays() {
  const site = deskAt(flag('paid-by')), model = flag('model');
  if (has('wallet')) throw new Error('with --paid-by the site pays, so there is nothing for --wallet to do. Leave one of the two out. A site that charges for an answer is paid with --pay <keypair.json>');
  const mine = inviteTo(site), conn = rpcConnection(rpc()), purse = purseOf(conn, true), book = bookTo(site), holding = book ? null : await holdingTo(site);
  let price: string | null = null, heard = false;
  const models = async () => {
    const offers = await offersOf(site, fetchPeer, mine.with.invite);
    price = offers.charge;
    if (!heard) mine.took();
    heard = true;
    return offers.models;
  };
  const record = recordFrom();
  const router = (log: Parameters<typeof paidRouter>[0]['log']) => paidRouter({ site, ...(record ? { record } : {}), ...mine.with, ...(book ? { pass: book } : holding ? { pass: holding.pass } : {}), listedKey: listedOn(conn), get: fetchPeer, ...(purse ? { purse } : {}), models, ...(model ? { model } : {}), log });
  return { site, model, invited: !!mine.with.invite, purse, holding, book, models, price: () => price, router, record };
}

/** The file `--record` names, open for the answers to come. */
function recordFrom(): Recorder | null {
  if (!has('record') && !process.env.ORRERY_RECORD) return null;
  const file = flag('record', process.env.ORRERY_RECORD);
  return recorder(file && !file.startsWith('--') ? expand(file) : file, ed25519Verify, (line) => console.error(line));
}

/** `orrery mcp --paid-by <site>`: what `orrery router --paid-by` does, inside the MCP server, on a port only it is told.
 * A site that is away or refuses is said in the answer to a tool, where the person at the agent reads it. */
async function mcpPaidBy(version: string, own: Pick<McpOptions, 'shelf' | 'web' | 'kept' | 'notes'>) {
  for (const o of ['router', 'near', 'private', 'agent']) if (has(o)) throw new Error(`--${o} is for a router of your own, and with --paid-by there is none: ${flag('paid-by')} picks the node and pays`);
  const by = await siteThatPays(), server = by.router((line) => console.error(line));
  await new Promise<void>((up, no) => server.once('error', no).listen(0, '127.0.0.1', up));
  server.unref();
  serveMcp(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, version, undefined, null, { paidBy: by.site.host, ...own });
}

/** `orrery router --paid-by <site>`: the same address for AI tools, with no wallet. The site carries what they ask, sealed
 * here, and pays (router/paidby.ts). */
async function routerPaidBy() {
  const by = await siteThatPays(), { site, model, purse, holding, book } = by, port = Number(flag('port', String(ROUTER_PORT)));
  const ink = process.stdout.isTTY ? inkOf(process.env) : PLAIN, say = (label: string, t: string) => console.log(row(label, t, process.stdout.columns || 80, ink));
  const now = await by.models(), price = by.price();
  // A key that is used up, or was never paid for, is said now and not with the first question.
  if (book && !book.left()) await book.renew();
  if (price && !purse && !holding && !book) throw new Error(`${site.host} charges $${price} for an answer. --pay <keypair.json> pays it from your wallet in USDC, up to $1 a day unless --per-day says otherwise`);
  if (model && model !== 'auto' && !now.includes(model)) throw new Error(`${site.host} does not pay for ${model} right now${now.length ? `. It answers with ${now.slice(0, 12).join(', ')}` : ''}`);
  const server = by.router((line, short) => (short && process.stdout.isTTY ? say(...short) : console.log(line)));
  await new Promise<void>((up, no) => server.once('error', no).listen(port, '127.0.0.1', up)).catch((e: NodeJS.ErrnoException) => {
    throw e.code === 'EADDRINUSE' ? new Error(`port ${port} is taken${port === ROUTER_PORT ? ', maybe by a router that runs already' : ''}. Name another one with --port`) : e;
  });
  onStop(async () => {
    const over = new Promise<void>((done) => server.close(() => done()));
    server.closeIdleConnections();
    await Promise.race([over, new Promise((r) => setTimeout(r, 20_000))]);
    await by.record?.written();
  });
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  console.log(`your AI tools can use ${at}/v1 now\n`);
  if (book) say('pays', `${book.gift ? 'what you were given' : 'your key'}, with ${answersOf(book.left() ?? 0)} left. ${site.host} can tell that an answer was paid for, and not with which key`);
  else if (holding) say('pays', `${site.host}, for ${holding.held.passes.length} more questions today. Each goes with a pass that says a holder is asking, and not which one`);
  else if (price && purse) say('pays', `your wallet ${purse.address}: $${price} an answer to ${site.host}, up to $${flag('per-day', '1')} a day. No account, no SOL needed`);
  else say('pays', `${site.host}${by.invited ? ', with your invite' : ''}. No wallet and no account here`);
  say('answers', !now.length ? 'no node can answer for it right now. This keeps looking' : model ? `${model === 'auto' ? 'any of its models' : model}, whichever model a tool names` : `${now.slice(0, 6).join(', ')}${now.length > 6 ? ` and ${now.length - 6} more` : ''}`);
  say('sealed', `on this computer, to the key a node has in its listing on Solana. ${site.host} carries a box it cannot open`);
  if (by.record) say('record', `every answer goes into ${by.record.path} with what was asked for it, in plain text and on this computer only`);
  console.log(`
Point a tool at it:
  OPENAI_BASE_URL=${at}/v1 OPENAI_API_KEY=orrery

Or ask it from a terminal:
  ${CLI} ask "What is a payment channel?"
`);
}

/** The wallet that pays a site for its answers, when --pay names one. */
function purseOf(conn: ReturnType<typeof rpcConnection>, everyDay = false): Purse | null {
  if (!has('pay')) return null;
  const file = flag('pay'), dollarsOf = (name: string, usual: number) => {
    const n = has(name) ? Number(flag(name)) : usual;
    if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} is a number of dollars above 0`);
    return BigInt(Math.round(n * 1e6));
  };
  if (!file || file.startsWith('--') || !existsSync(expand(file))) throw new Error(`--pay takes the key file of the wallet that pays, and ${file && !file.startsWith('--') ? `there is none at ${file}` : 'none was named'}. ${CLI} wallet new makes one`);
  return new Purse({ wallet: loadKeypair(expand(file)), mint: mint(), most: dollarsOf('most', 0.05), ...(everyDay ? { perDay: dollarsOf('per-day', 1) } : {}), blockhash: async () => (await conn.getLatestBlockhash('confirmed')).blockhash });
}

const NO_SITE = '--invite goes with --paid-by and the site that gave it to you';

async function router() {
  if (has('paid-by')) return routerPaidBy();
  const keepNone = keepNoneFrom(flag('keep', process.env.ORRERY_KEEP));
  if (keepNone && (has('record') || process.env.ORRERY_RECORD)) throw new Error('--keep none writes nothing about your requests to disk, and --record writes all of it. Leave one of the two out');
  const record = recordFrom();
  if (has('invite')) throw new Error(NO_SITE);
  const sealWordsPath = flag('seal-words', process.env.ORRERY_SEAL_WORDS) || undefined;
  if (sealWordsPath && !existsSync(expand(sealWordsPath))) throw new Error(`--seal-words: there is no file at ${sealWordsPath}`);
  const sealWords = sealWordsPath ? parseSealWords(readFileSync(expand(sealWordsPath), 'utf8'), sealWordsPath) : undefined;
  const proxy = nodeProxy();
  if (proxy && !(await proxyAnswers(proxy))) throw new Error(proxyDownLine(proxy));
  const conn = rpcConnection(rpc());
  const walletPath = walletFlag();
  const wallet = walletPath ? loadKeypair(expand(walletPath)) : null;
  const session = loadOrCreateKeypair(home('router', 'session.json'));
  const route = (flag('route', 'auto') as Route);
  if (!ROUTES.includes(route)) throw new Error(`unknown route ${route}`);
  const minFirmware = flag('min-firmware') ? parseFirmware(flag('min-firmware')!) : null;
  if (flag('min-firmware') && !minFirmware) throw new Error('--min-firmware is four numbers: <boot loader>.<tee>.<snp>.<microcode>, e.g. 3.0.8.115');
  const keepDays = keepDaysFrom(flag('keep-days', process.env.ORRERY_KEEP_DAYS));
  const trustFirst = has('trust-first-image') || process.env.ORRERY_TRUST_FIRST_IMAGE === '1';
  const enclaveImages = parseEnclaveImages(flag('enclave-images', process.env.ORRERY_ENCLAVE_IMAGES) ?? '');
  const enclaveSources = parseSources(flag('enclave-sources', process.env.ORRERY_ENCLAVE_SOURCES) ?? '');
  const registry = new Registry(conn, { allowDev: has('allow-dev-enclaves'), measurements: enclaveImages, minFirmware, allowOutdated: has('allow-outdated'), fullCheck: has('full-check') || process.env.ORRERY_FULL_CHECK === '1', trustFirst, sources: enclaveSources, anyImage: has('any-enclave-image') || process.env.ORRERY_ANY_ENCLAVE_IMAGE === '1' }, home('router', 'pins.json'), keepNone ? undefined : home('router', 'watched.json'), keepNone ? undefined : home('router', 'first-images.json'), keepNone ? undefined : home('router', 'trips.jsonl'));
  const channels = new Channels(conn, wallet, session, mint(), home('router', 'channels.json'), {
    deposit: dollars(flag('deposit', '2')!), topUpBelow: dollars(flag('top-up-below', '0.25')!), dailyCap: dollars(flag('daily-cap', '5')!),
  });
  if (has('lan-models') && lanFlag(argv, 'lan-listen', process.env.ORRERY_LAN_LISTEN ?? String(LAN_PORT)) === undefined && !process.env.ORRERY_LAN_LISTEN) throw new Error('--lan-models lists the models nodes on this network serve: give --lan-listen too, so the router hears where they are');
  if (has('lan-only') && lanFlag(argv, 'lan-listen', process.env.ORRERY_LAN_LISTEN ?? String(LAN_PORT)) === undefined && !process.env.ORRERY_LAN_LISTEN) throw new Error('--lan-only sends requests only to the nodes reached on this network: give --lan-listen too, so the router hears where they are');
  if (has('lan-first') && lanFlag(argv, 'lan-listen', process.env.ORRERY_LAN_LISTEN ?? String(LAN_PORT)) === undefined && !process.env.ORRERY_LAN_LISTEN) throw new Error('--lan-first asks the nodes reached on this network first: give --lan-listen too, so the router hears where they are');
  const port = Number(flag('port', String(ROUTER_PORT)));
  const newcomers = newcomersFrom(flag('newcomers', process.env.ORRERY_NEWCOMERS)), atOnce = atOnceFrom(flag('at-once', process.env.ORRERY_AT_ONCE));
  const r = new Router({ port, route, ...(record ? { record } : {}), minReputation: Number(flag('min-reputation', '0.2')), newcomers, atOnce, registry, channels, conn, refreshSecs: Number(flag('refresh', String(DEFAULT_REFRESH_SECS))), patienceMs: Math.max(0, Number(flag('patience', '8'))) * 1000, frameMs: frameMsFrom(flag('frame-ms', process.env.ORRERY_FRAME_MS), 100), wordByWord: has('word-by-word') || process.env.ORRERY_WORD_BY_WORD === '1', peers: (flag('peer', process.env.ORRERY_PEERS) ?? '').split(',').map((p) => p.trim()).filter((p) => /^https?:\/\//.test(p)), peersFile: flag('peers-file', process.env.ORRERY_PEERS_FILE), shareNotes: has('share-notes'), relayPort: flag('relay') !== undefined ? Number(flag('relay')) : undefined, trustPeers: has('trust-peers'), meetPeers: has('meet-peers'), meetMax: flag('meet-max') !== undefined ? Number(flag('meet-max')) : undefined, relayHost: flag('relay-host'), relayPerClient: flag('relay-per-client') !== undefined ? Number(flag('relay-per-client')) : undefined, relayPeersOnly: has('relay-peers-only'), relayHoldersOnly: has('relay-holders-only'), lanListen: lanFlag(argv, 'lan-listen', process.env.ORRERY_LAN_LISTEN ?? String(LAN_PORT)) ?? process.env.ORRERY_LAN_LISTEN, lanAnnounce: lanFlag(argv, 'lan-announce', null) ?? process.env.ORRERY_LAN_ANNOUNCE, lanPeers: has('lan-peers'), lanShareHolders: has('lan-share-holders'), lanFirst: has('lan-first'), local: flag('local', process.env.ORRERY_LOCAL) || undefined, localUpTo: flag('local-up-to', process.env.ORRERY_LOCAL_UP_TO) || undefined, keep: keepNone ? 'none' : undefined, keepDays, lanOnly: has('lan-only'), lanModels: has('lan-models'), holderModels: has('holder-models'), weightsModels: has('weights-models'), privateModels: has('private-models') || process.env.ORRERY_PRIVATE_MODELS === '1', holderOnly: has('holder-only') || process.env.ORRERY_HOLDER_ONLY === '1', keepPlace: has('keep-place') || process.env.ORRERY_KEEP_PLACE === '1', lanUrl: flag('lan-url', process.env.ORRERY_LAN_URL), proxyViaPeers: has('proxy-via-peers') || has('spread-relays'), spreadRelays: has('spread-relays'), relayMaxBytes: flag('relay-max-mb') !== undefined ? Math.max(0, Number(flag('relay-max-mb'))) * 1024 * 1024 : undefined, holders: new HolderBook(conn, 60_000, undefined, { serveStale: true }), aliases: parseAliases(flag('alias', process.env.ORRERY_ALIASES)), maxPrice: parseCeiling(flag('max-price', process.env.ORRERY_MAX_PRICE)), maxCost: flag('max-cost', process.env.ORRERY_MAX_COST) || undefined, agentCaps: parseAgentCaps(flag('agent-cap', process.env.ORRERY_AGENT_CAPS)), agentModels: parseAgentModels(flag('agent-models', process.env.ORRERY_AGENT_MODELS)), agentRoutes: parseAgentRoutes(flag('agent-route', process.env.ORRERY_AGENT_ROUTES)), agentWeights: parseAgentWeights(flag('agent-weights', process.env.ORRERY_AGENT_WEIGHTS)), privateOnly: has('private-only') || process.env.ORRERY_PRIVATE_ONLY === '1', paymentInsideOnly: has('payment-inside') || process.env.ORRERY_PAYMENT_INSIDE === '1', sealSecrets: has('seal-secrets') || process.env.ORRERY_SEAL_SECRETS === '1', sealWords, observedPath: home('router', 'observed.json'), peerNotesPath: home('router', 'peer-notes.json') });
  await r.start();
  // The proxy is checked from the far side before anything is paid for: a node says what address it saw.
  const far = await r.checkProxy();
  if (far?.givenAway) {
    await r.close();
    throw new Error(`${far.line}. The router does not run behind a proxy that gives this computer's address away`);
  }
  // The router lets answers in flight finish and hands over the vouchers still on their way before it goes.
  onStop(async () => {
    const left = await r.drain(20_000);
    if (left) console.log(`stopped with ${left} still in flight; a node may be owed for an answer it has no voucher for yet (the next request to it pays)`);
  });
  const usable = registry.usable().length;
  if (proxy) console.log(`nodes and the Solana RPC are reached through the proxy at ${proxy.label}. ${far ? far.line[0].toUpperCase() + far.line.slice(1) : ''}`);
  if (registry.pinsLine) console.log(registry.pinsLine);
  if (NEWCOMER_ROUTES.includes(route)) console.log(newcomersLine(newcomers));
  if (has('private-only') || process.env.ORRERY_PRIVATE_ONLY === '1') console.log('private only: every request is sealed to an enclave this router verified, or refused; /v1/models lists only the models one serves');
  else if (has('seal-secrets') || process.env.ORRERY_SEAL_SECRETS === '1') console.log(SEAL_SECRETS_LINE);
  if (sealWords && !(has('private-only') || process.env.ORRERY_PRIVATE_ONLY === '1')) console.log(sealWordsLine(sealWords.length, sealWordsPath!));
  if (has('payment-inside') || process.env.ORRERY_PAYMENT_INSIDE === '1') console.log(paymentInsideStartLine(registry.usable().map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 8), inside: readsInside(e) }))));
  if (trustFirst) console.log(TRUST_FIRST_LINE);
  if (enclaveSources.length) console.log(sourcesLine(enclaveSources));
  for (const line of allowListLines(enclaveImages, registry.usable().map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 8), image: e.account.teeKind ? Buffer.from(e.account.teeMeasurement).toString('hex') : null })))) console.log(line);
  if (has('holder-only') || process.env.ORRERY_HOLDER_ONLY === '1') console.log('holder only: every request asks only the nodes that give this wallet its $OREY holder price, or is refused; x-orrery-holder-only: 0 sends one past it');
  if (has('keep-place') || process.env.ORRERY_KEEP_PLACE === '1') console.log('keep your place: every request asks a busy node that keeps $OREY holders\' places to hold this wallet\'s slot for its next step; x-orrery-keep-place: 0 sends one without');
  console.log(`${NAME} router on http://127.0.0.1:${port}/v1  ·  ${usable} providers  ·  route ${route}  ·  ${wallet ? `wallet ${wallet.publicKey.toBase58().slice(0, 6)}…` : 'no wallet (read-only)'}`);
  for (const line of privateStartLines(registry.offering().map((e) => ({ name: e.manifest?.name ?? e.address.slice(0, 8), models: (e.manifest?.models ?? []).map((m) => m.id), tee: e.tee ? { verified: e.tee.verified, reason: e.tee.reason } : null })))) console.log(line);
  // Said once, so nobody wonders which wallet is paying: the one in the home folder was picked up, not passed in.
  if (wallet && !flag('wallet', process.env.ORRERY_WALLET)) console.log(`using the wallet in ${home('wallet.json')} (made by ${CLI} wallet new); --wallet <file> uses another`);
  console.log(`session key ${session.publicKey.toBase58()} signs vouchers; console at http://127.0.0.1:${port}/`);
  const s = await r.standing();
  if (s && s.balance > 0n) {
    const at = registry.usable().filter((e) => e.manifest?.holder?.tiers.some((t) => s.balance * 10_000n >= s.supply * BigInt(t.share))).length;
    console.log(`holder: this wallet holds ${sharePct(s)} of the network token's supply · holder prices at ${at} provider${at === 1 ? '' : 's'}`);
  }
}

/** What `orrery models` says beside a model listed for a kind of work other than chat: where it is sent, and for speech
 * what it is billed on. */
const modelsKindNote = (kind: ModelKind, cheapest?: { input: number; output: number }) => `${kind} (/v1/${kindPath(kind)}${kind === 'speech' ? `, billed on the text: one input token per 4 characters${cheapest ? `, from $${(cheapest.input / 4 / 1e6).toFixed(2)} per million characters` : ''}` : kind === 'image' ? `, billed as 1,000 output tokens an image${cheapest ? `, from $${((cheapest.output * IMAGE_TOKENS) / 1e12).toFixed(4)} an image` : ''}` : ''})`;

type RouterModel = { id: string; providers: number; weights?: WeightsSeen & { of: number }; private_providers?: number; kind?: ModelKind; holders_only?: { nodes: number; opens_at?: string }; holder_slots?: HolderSlotsSeen; holder_price?: { nodes: number; best_off: number }; holder_listed?: { nodes: number; best_off: number }; holder_max_output?: { nodes: number; up_to: number; others: number; open_to_you: number }; holder_context?: { nodes: number; up_to: number; others: number; open_to_you: number }; holder_hours?: { nodes: number; hours: { from: string; to: string }[]; in_now: number; open_to_you: number }; holder_wallet_cap?: { nodes: number; up_to: number; others: number; open_to_you: number }; pricing: { prompt_per_million: number; completion_per_million: number; cached_prompt_per_million?: number } };

async function listModels() {
  // A router running on this computer already holds every node's price list: ask it, and nothing is read from the chain.
  // Its list also says where this wallet gets its $OREY holder price. Without one (or with --chain) the lists are read.
  const at = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
  const fromRouter = has('chain') ? null : ((await fetchWithTimeout(`${at}/v1/models?holder_only=0`, { timeoutMs: 2_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { data?: RouterModel[] } | null);
  if (fromRouter?.data) {
    const units = (v: number) => Math.round(v * 1e6);
    const listed = fromRouter.data.filter((m) => !/:(lan|holder)$/.test(m.id));
    if (!listed.length) return console.log(`No models listed yet.\n${routerQuoteNote(at)}`);
    for (const m of listed) {
      const cheapest = { input: units(m.pricing.prompt_per_million), output: units(m.pricing.completion_per_million) };
      console.log(`${m.id.padEnd(40)} ${String(m.providers).padStart(3)} ${m.providers === 1 ? 'provider ' : 'providers'}  from ${perMillion(cheapest.input)} in · ${perMillion(cheapest.output)} out${m.pricing.cached_prompt_per_million !== undefined ? ` · cached in from ${perMillion(units(m.pricing.cached_prompt_per_million))}` : ''}${m.private_providers ? `  · ${m.private_providers} private` : ''}${holdersOnlyNote(m.holders_only?.nodes ?? 0, m.providers, m.holders_only?.opens_at ? utcMinute(m.holders_only.opens_at) : null)}${holderSlotsNote(m.holder_slots, '  \u00b7 ')}${m.kind ? `  · ${modelsKindNote(m.kind, cheapest)}` : ''}${holderPriceModelsNote(m.holder_price)}${holderListedModelsNote(m.holder_listed)}${holderLongerModelsNote(m.holder_max_output)}${holderContextModelsNote(m.holder_context)}${holderHoursModelsNote(m.holder_hours)}${holderWalletCapModelsNote(m.holder_wallet_cap)}`);
      const weightsSaid = weightsLine(m.weights, m.providers);
      if (weightsSaid) console.log(`    ${weightsSaid}`);
    }
    return console.log(routerQuoteNote(at));
  }
  const registry = new Registry(rpcConnection(rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
  await registry.refresh();
  const rows = registry.catalog();
  if (!rows.length) return console.log('No models listed yet.');
  for (const m of rows) {
    console.log(`${m.id.padEnd(40)} ${String(m.providers).padStart(3)} ${m.providers === 1 ? 'provider ' : 'providers'}  from ${perMillion(m.cheapest.input)} in · ${perMillion(m.cheapest.output)} out${m.cachedFrom !== null ? ` · cached in from ${perMillion(m.cachedFrom)}` : ''}${m.private ? `  · ${m.private} private` : ''}${holdersOnlyNote(m.holders, m.providers)}${m.kind ? `  · ${modelsKindNote(m.kind, m.cheapest)}` : ''}`);
    const weightsSaid = weightsLine(m.weights, m.providers);
    if (weightsSaid) console.log(`    ${weightsSaid}`);
  }
}

const tiersText = (t?: HolderTier[]) => (t?.length ? `holders ${t.map((x) => `${x.share / 100}%→−${x.off / 100}%`).join(' ')}  ` : '');
/** `orrery providers` beside a node that keeps slots for $OREY holders, from its /health. */
export const holderSlotsText = (h?: { kept: number; of: number }) => (h ? `keeps ${h.kept} of ${h.of} slots for $OREY holders  ` : '');

type RouterProvider = { address: string; name: string | null; active: boolean; problem?: string | null; models: number; settled: string; redeems: number; modelServer?: 'up' | 'down' | null; healthMs?: number | null; burn?: { share: number }; holderTiers?: HolderTier[]; yourOff?: number; holderSlots?: { kept: number; of: number }; holdersFirst?: { until: string; youGetIn: boolean }; holderHours?: { from: string; to: string; youGetIn: boolean }; operatorHolds?: { holds: boolean; readAt: string }; tee?: { reason: string } | null; watched?: Parameters<typeof sawLine>[0]; observed?: Parameters<typeof sawLine>[1]; bills?: Parameters<typeof sawLine>[3] };

async function listProviders() {
  const serverText = (e: { upstream?: 'up' | 'down' | null; healthMs?: number | null }) => (e.upstream === 'up' ? `model server up (${e.healthMs} ms)  ` : e.upstream === 'down' ? 'model server down, routers skip it  ' : '');
  // A router running on this computer already holds every listing and checks each node's health: ask it, and nothing is
  // read from the chain and no node is asked. It also says at which nodes this wallet's $OREY gets its holder price.
  const at = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
  const fromRouter = has('chain') ? null : ((await fetchWithTimeout(`${at}/orrery/status`, { timeoutMs: 2_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { providers?: RouterProvider[] } | null);
  if (Array.isArray(fromRouter?.providers)) {
    const now = Date.now();
    for (const p of fromRouter.providers) {
      console.log(`${p.address}  ${(p.name ?? '?').padEnd(24)} ${p.active ? 'open  ' : 'closed'}  settled $${p.settled} in ${p.redeems} redeems  ${p.models} models  ${serverText({ upstream: p.modelServer, healthMs: p.healthMs })}${p.burn ? `pledges ${p.burn.share / 100}% to the burn  ` : ''}${tiersText(p.holderTiers)}${holderPriceProviderNote(p.yourOff)}${holderSlotsText(p.holderSlots ?? undefined)}${holdersFirstNodeText(p.holdersFirst)}${holderHoursNodeText(p.holderHours, now)}${operatorTieNodeText(p.operatorHolds)}${p.tee ? `enclave: ${p.tee.reason}` : ''}${p.problem ? `  \u2717 ${p.problem}` : ''}`);
      const saw = sawLine(p.watched, p.observed, now, p.bills);
      if (saw) console.log(`    ${saw}`);
    }
    return console.log(routerProvidersNote(at));
  }
  const registry = new Registry(rpcConnection(rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
  await registry.refresh();
  await registry.checkHealth();
  // What this computer's router saw of each node, from the records it keeps in its home: no request is made for it.
  const watched = loadWatched(home('router', 'watched.json'));
  const seen = new Stats(home('router', 'observed.json'));
  // And each node's bills against the prices it listed, from the router's log of the answers it paid for.
  const billsBy = new Map(bills(readTrips(home('router', 'trips.jsonl')), 86_400_000).map((x) => [x.provider, x]));
  for (const e of registry.entries.values()) {
    const a = e.account;
    console.log(`${e.address}  ${(e.manifest?.name ?? '?').padEnd(24)} ${a.active ? 'open  ' : 'closed'}  settled $${usd(a.settled, 2)} in ${a.redeems} redeems  ${e.manifest?.models.length ?? 0} models  ${serverText(e)}${e.manifest?.burn ? `pledges ${e.manifest.burn.share / 100}% to the burn  ` : ''}${tiersText(e.manifest?.holder?.tiers)}${holderSlotsText(e.holderSlots)}${e.tee ? `enclave: ${e.tee.reason}` : ''}${e.problem ? `  ✗ ${e.problem}` : ''}`);
    for (const b of e.behind ?? []) console.log(`    ${b.enclaved!.name}\u2019s enclave behind it: ${b.manifest?.models.map((m) => m.id).join(', ')}  ${b.tee!.verified ? 'verified, ' : 'not used: '}${b.tee!.reason}`);
    const saw = sawLine(watched.get(e.address), seen.all().get(e.address), Date.now(), billsBy.get(e.address));
    if (saw) console.log(`    ${saw}`);
  }
}

async function listChannels() {
  const conn = rpcConnection(rpc());
  const session = loadOrCreateKeypair(home('router', 'session.json'));
  const local = new Channels(conn, null, session, mint(), home('router', 'channels.json'), { deposit: 0n, topUpBelow: 0n, dailyCap: 0n }).list();
  const walletPath = walletFlag();
  const address = flag('address') ?? (walletPath ? loadKeypair(expand(walletPath)).publicKey.toBase58() : null);
  const rows = new Map<string, { a: ReturnType<typeof decodeChannel> | null; signed: bigint | null }>();
  for (const c of local) {
    const info = await conn.getAccountInfo(new PublicKey(c.channel));
    rows.set(c.channel, { a: info ? decodeChannel(info.data) : null, signed: c.cumulative });
  }
  if (address) {
    // The chain also knows the channels this router has no record of (a new machine, a wiped home folder).
    const found = await conn.getProgramAccounts(programId(), {
      filters: [
        { memcmp: { offset: 0, bytes: Buffer.from(ACCOUNT.Channel).toString('base64'), encoding: 'base64' } },
        { memcmp: { offset: 8, bytes: new PublicKey(address).toBase58() } },
      ],
    });
    for (const f of found) if (!rows.has(f.pubkey.toBase58())) rows.set(f.pubkey.toBase58(), { a: decodeChannel(f.account.data), signed: null });
  }
  if (!rows.size) {
    console.log(`No channels yet. The first request to a provider opens one.${address ? '' : ` Add --wallet <keypair.json> or --address <pubkey> to look on chain as well as in ${home('router', 'channels.json')}.`}`);
    return;
  }
  // What is unspent in a channel comes back with its deposit when it is closed: the deposit less what this router
  // signed, or, for a channel it has no record of, at most the deposit less what the node has redeemed.
  let unspentAll = 0n, open = 0, guessed = false;
  for (const [channel, { a, signed }] of rows) {
    if (!a) {
      console.log(`${channel}  closed`);
      continue;
    }
    const state = a.closingAt === 0n ? 'open' : `closing, ready after ${new Date(Number(a.closingAt) * 1000).toISOString()}`;
    const head = `${channel}  provider ${a.provider.toBase58().slice(0, 8)}…  deposit $${usd(a.deposit, 2)}  redeemed $${usd(a.redeemed)}  ${state}`;
    open++;
    if (signed !== null) {
      const unspent = a.deposit > signed ? a.deposit - signed : 0n;
      unspentAll += unspent;
      console.log(`${head}  you signed $${usd(signed)}  unspent $${usd(unspent)}`);
      continue;
    }
    const upTo = a.deposit > a.redeemed ? a.deposit - a.redeemed : 0n;
    unspentAll += upTo;
    guessed = true;
    const mine = a.sessionKey.equals(session.publicKey);
    const note = a.closingAt !== 0n
      ? 'not in your records'
      : mine
        ? 'not in your records; the router picks it back up on its next request to this provider'
        : `not in your records and signed by another session key; to get the deposit back: ${CLI} close ${channel} --wallet <keypair.json>`;
    console.log(`${head}  unspent up to $${usd(upTo)}  ${note}`);
  }
  if (open) console.log(`Unspent: ${guessed ? 'up to ' : ''}$${usd(unspentAll)} across ${open} channel${open === 1 ? '' : 's'}. Closing one gives its unspent deposit and its account rent back to the wallet that opened it: ${CLI} close <channel>`);
  if (!address) console.log(`Add --wallet <keypair.json> or --address <pubkey> to include channels this router has no record of.`);
}

/** `orrery bill`: the lines this computer keeps, or the ones in a file, against the hash the program holds. */
async function bill() {
  const slip = argv.slice(1).find((a, i, all) => (a.startsWith('--') ? !['--channel', '--desk', '--json', '--out', '--check', '--rpc'].includes(a) : !['--channel', '--out', '--check', '--rpc'].includes(all[i - 1] ?? '')));
  if (slip) throw new Error(`${CLI} bill does not know ${slip}. ${CLI} bill compares, --out <file> writes the lines for somebody else, --check <file> checks such a file`);
  for (const f of ['channel', 'out', 'check']) if (has(f) && (!flag(f) || flag(f)!.startsWith('--'))) throw new Error(`--${f} needs ${f === 'channel' ? 'a channel address' : 'a file'} after it`);
  const from = flag('check'), only = flag('channel'), dir = join(has('desk') ? home('desk') : home('router'), 'bills');
  let bills: { channel: string; name?: string; lines: (BillLine | null)[] }[];
  if (from) {
    const path = expand(from);
    if (!existsSync(path)) throw new Error(`there is no file at ${path}`);
    const file = parseBillFile(readFileSync(path, 'utf8'));
    if (file.program !== programId().toBase58()) throw new Error(`this bill is for channels of another program, ${file.program}`);
    bills = file.channels;
  } else {
    const names = new Map(readTrips(home('router', 'trips.jsonl')).map((t) => [t.provider, t.providerName]));
    bills = billsIn(dir).map((channel) => { const lines = readBillOf(dir, channel), node = nodeOf(lines); return { channel, name: node ? names.get(node) : undefined, lines }; }).filter((b) => b.lines.length);
  }
  if (only) bills = bills.filter((b) => b.channel === only);
  if (!bills.length) {
    if (from || only) process.exitCode = 1;
    return console.log(only ? `there is no bill for channel ${only} ${from ? 'in that file' : 'on this computer'}` : `No bill yet. ${has('desk') ? 'A desk' : 'Your router'} writes a line in ${tilde(dir)} for each answer it pays for from its own wallet, starting with this version.`);
  }
  const keys = bills.map((b) => new PublicKey(b.channel)), conn = rpcConnection(rpc()), infos: ({ data: Buffer; owner: PublicKey } | null)[] = [];
  for (let i = 0; i < keys.length; i += 100) infos.push(...(await conn.getMultipleAccountsInfo(keys.slice(i, i + 100))));
  const seen = bills.map((b, i) => {
    const info = infos[i];
    if (info && !info.owner.equals(programId())) throw new Error(`${b.channel} is not a payment channel`);
    const a = info ? decodeChannel(info.data) : null, chain = a ? { redeemed: a.redeemed, deposit: a.deposit, usageHash: a.usageHash } : null;
    // A file that says another node was paid than the channel pays is not that channel's bill.
    const node = nodeOf(b.lines), wrong = a && node && node !== a.provider.toBase58();
    const check = chain ? (wrong ? { state: 'changed' as const, line: 1 } : checkBill(b.lines, chain)) : null, total = totalOf(b.lines);
    return { ...b, payer: a?.payer.toBase58() ?? null, node: a?.provider.toBase58() ?? node, chain, check, total, said: billLines({ name: b.name ?? node ?? 'a node', channel: b.channel, chain, check, total, whose: from ? 'this' : 'your' }) };
  });
  const bad = seen.filter((s) => !s.said.ok).length, proved = seen.filter((s) => s.said.proved);
  process.exitCode = bad || (from && !proved.length) ? 1 : 0;
  const out = flag('out');
  if (out) {
    if (bad) throw new Error(`nothing was written: ${bad === 1 ? 'a channel here is' : `${bad} channels here are`} not the same as on Solana. ${CLI} bill says which line`);
    const file: BillFile = { orrery: 'bill/1', made: new Date().toISOString(), program: programId().toBase58(), channels: bills.map((b) => ({ channel: b.channel, ...(b.name ? { name: b.name } : {}), lines: b.lines.filter((l): l is BillLine => !!l) })) };
    try { writeFileSync(expand(out), `${JSON.stringify(file)}\n`, { flag: 'wx', mode: 0o600 }); } catch (e) { throw (e as NodeJS.ErrnoException).code === 'EEXIST' ? new Error(`${out} is there already; name another file`) : e; }
  }
  if (has('json')) return console.log(JSON.stringify(seen.map((s) => ({ channel: s.channel, node: s.node, payer: s.payer, state: s.check?.state ?? 'closed', answers: s.total.answers, total: usd(s.total.units), ...(s.chain ? { deposit: usd(s.chain.deposit), cashed: usd(s.chain.redeemed), hash: s.chain.usageHash.toString('hex') } : {}), ...(s.check?.state === 'same' ? { proved: { answers: s.check.answers, paid: usd(s.check.units) } } : {}), ...(s.check?.state === 'changed' ? { line: s.check.line } : {}) })), null, 2));
  for (const s of seen) console.log(`${s.said.lines.join('\n')}\n`);
  if (from) for (const p of new Set(seen.map((s) => s.payer).filter(Boolean))) console.log(`Paid from ${p}`);
  if (out) return console.log(`Wrote ${out}: ${seen.reduce((n, s) => n + s.total.answers, 0).toLocaleString('en-US')} answers, their models, token counts and prices. No question and no answer is in it. Whoever gets it checks it with no wallet: ${CLI} bill --check ${out}`);
  if (proved.length && !from) console.log(`Solana holds only the hash. To show somebody what it is made of: ${CLI} bill --out bill.json`);
}

async function provider(sub: string) {
  // A mistyped command is said before anything else, with the nearest one: not after reading provider.json.
  if (!PROVIDER_COMMANDS.includes(sub)) throw new Error(unknownCommand(sub, CLI, 'provider'));
  const cfgPath = flag('config');
  if (!cfgPath) throw new Error('--config <provider.json> is required');
  const cfg = readProviderConfig(expand(cfgPath), cfgPath, CLI);
  cfg.rpcUrl = flag('rpc', process.env.ORRERY_RPC_URL ?? cfg.rpcUrl) ?? cfg.rpcUrl;
  cfg.listen = Number(flag('port', process.env.PORT ?? '')) || cfg.listen || PROVIDER_PORT;
  // Where the model server is, when that differs from the config: a node in a container reaches one on its host this way.
  if (process.env.ORRERY_UPSTREAM_URL) cfg.upstream.baseUrl = process.env.ORRERY_UPSTREAM_URL;
  const lanAnnounce = lanFlag(argv, 'lan-announce', null) ?? process.env.ORRERY_LAN_ANNOUNCE;
  if (has('carry')) cfg.carry = cfg.carry || true;
  if (lanAnnounce) cfg.lan = { announce: lanAnnounce, url: flag('lan-url', process.env.ORRERY_LAN_URL) ?? cfg.lan?.url };
  const knows = flag('knows', process.env.ORRERY_KNOWS);
  if (knows) cfg.knows = knows.split(',').map((a) => a.trim()).filter(Boolean);
  const knowsFile = flag('knows-file', process.env.ORRERY_KNOWS_FILE);
  if (knowsFile) cfg.knowsFile = expand(knowsFile);
  // A node told to reach the RPC through a proxy (--proxy, --tor) does not start without it, as a router does not: checked
  // before anything asks the RPC.
  const startProxy = sub === 'start' ? nodeProxy() : null;
  if (startProxy && !(await proxyAnswers(startProxy))) throw new Error(proxyDownLine(startProxy).replace('The router does not fall back to reaching nodes directly', 'The node does not fall back to reaching the RPC directly'));
  if (sub === 'compose') {
    if (process.platform === 'win32') throw new Error('provider compose writes paths the way Mac and Linux write them, and a container cannot use the ones of Windows. Run it inside WSL, or keep the node on with orrery join');
    // A docker-compose file for this node: the official Node image running this package, nothing built or hosted by us.
    const out = flag('out', 'docker-compose.yml')!;
    const raw = readProviderConfig(expand(cfgPath), cfgPath, CLI);
    const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string;
    // The package the container runs: this version from npm, or what --package names (a pinned version, a packed file).
    const pkg = flag('package', `orrery-node@${version}`)!;
    // The wallet stays on this computer; the container node gets its address, read here from the file the config names.
    const walletFile = !raw.authority && raw.wallet ? expand(raw.wallet) : null;
    const authority = raw.authority ? undefined : walletFile && existsSync(walletFile) ? loadKeypair(walletFile).publicKey.toBase58() : undefined;
    if (!raw.authority && !authority) console.log(`note: the node in the container needs its wallet’s address: put it in "authority" in ${cfgPath}${walletFile ? ` (there is no wallet at ${raw.wallet} to read it from)` : ''}`);
    const text = composeFile({ cfg: raw, configPath: resolvePath(expand(cfgPath)), home: process.env.HOME || homedir(), pkg, port: cfg.listen, authority });
    if (has('print')) return console.log(text);
    // A node told to listen on this computer only would do the same inside the container, where nothing could reach it.
    if (/^(127\.0\.0\.1|localhost|::1)$/.test((raw as { host?: string }).host ?? '')) console.log(`note: "host": "${(raw as { host?: string }).host}" in ${cfgPath} makes the node listen inside the container only; remove it so routers can reach the node`);
    if (existsSync(out) && !has('force')) throw new Error(`${out} exists; pass --force to replace it`);
    writeFileSync(out, text);
    return console.log(`wrote ${out}. Start the node with: docker compose up -d\nIts numbers, from inside the container: docker compose exec node npx -y --package=${pkg} orrery provider status --config ${resolvePath(expand(cfgPath))}`);
  }
  if (sub === 'compare') {
    const registry = new Registry(rpcConnection(cfg.rpcUrl ?? rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
    await registry.refresh();
    // This node's own listing is left out of the others: named by "authority", or by the wallet that lists it.
    const self = cfg.authority ? pda.provider(new PublicKey(cfg.authority)).toBase58() : cfg.wallet && existsSync(expand(cfg.wallet)) ? pda.provider(loadKeypair(expand(cfg.wallet)).publicKey).toBase58() : null;
    if (has('private')) {
      // --private: only the listings a :private request can go to, their enclave verified here as a router verifies it
      // (--allow-dev-enclaves for local testing), and whether this node's own enclave passes the same check.
      const { rows, outside } = comparePrivate(cfg.models.map((m) => ({ id: m.id, price: m.price, kind: m.kind })), registry.usable(), self);
      const own = ownEnclave(self ? registry.entries.get(self) : undefined);
      if (has('json')) return console.log(JSON.stringify({ private: true, own, outside, rows: rows.map((r) => ({ ...r, myCost: usd(r.myCost), lowestCost: r.lowestCost === null ? null : usd(r.lowestCost) })) }, null, 2));
      return console.log(renderComparePrivate(cfg.name, rows, own, outside));
    }
    const rows = compare(cfg.models.map((m) => ({ id: m.id, price: m.price, kind: m.kind })), registry.usable(), self);
    if (has('json')) return console.log(JSON.stringify(rows.map((r) => ({ ...r, myCost: usd(r.myCost), lowestCost: r.lowestCost === null ? null : usd(r.lowestCost) })), null, 2));
    return console.log(renderCompare(cfg.name, rows));
  }
  if (sub === 'price') {
    // orrery provider price --config provider.json [--beat 5] [--floor 0.02/0.08] [--write]
    const registry = new Registry(rpcConnection(cfg.rpcUrl ?? rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
    await registry.refresh();
    const self = cfg.authority ? pda.provider(new PublicKey(cfg.authority)).toBase58() : null;
    const beatPct = Number(flag('beat', '5'));
    if (!Number.isFinite(beatPct) || beatPct < 0 || beatPct >= 100) throw new Error('--beat is a percentage under the cheapest listing, 0 to 99');
    const rows = reprice(cfg.models.map((m) => ({ id: m.id, price: m.price })), registry.usable(), self, { beatPct, floor: parseCeiling(flag('floor')) });
    if (has('json')) return console.log(JSON.stringify(rows, null, 2));
    const write = has('write') && rows.some((r) => r.changed);
    if (write) {
      // Only the prices change in the file; everything else is written back as it was read.
      const raw = readProviderConfig(expand(cfgPath), cfgPath, CLI);
      for (const r of rows) if (r.changed) raw.models.find((m) => m.id === r.model)!.price = r.to;
      writeFileSync(expand(cfgPath), `${JSON.stringify(raw, null, 2)}\n`);
    }
    return console.log(renderReprice(cfg.name, rows, write));
  }
  if (sub === 'earnings') {
    // By network: what this node billed for answers at its address on its own network (--lan-announce) against the rest.
    const by = flag('by', 'model') === 'channel' ? 'provider' : flag('by') === 'network' ? 'network' : 'model';
    // By kind: the rows by model folded by what each model does in this node's listing (chat, embeddings, rerank).
    const byKind = flag('by') === 'kind';
    // By sealed: what came sealed to this node's enclave key, what did not, and what was logged before the node said.
    const bySealed = flag('by') === 'sealed';
    const label = bySealed ? 'sealed' : byKind ? 'kind' : by === 'provider' ? 'channel' : by === 'network' ? 'network' : 'model';
    const since = flag('since', '24h')!;
    const log = `${expand(cfg.dataDir ?? home('provider'))}/served.jsonl`;
    const recordedFrom = sealingSince(expand(cfg.dataDir ?? home('provider')));
    const summed = bySealed ? sealedRows(readTrips(log), windowMs(since), recordedFrom) : summarize(readTrips(log), by, windowMs(since));
    const total = summed.total;
    const rows = byKind ? rowsByKind(summed.rows, cfg.models) : summed.rows;
    const sealedSaid = bySealed ? sealedEarnedLines({ name: cfg.name, since, inEnclave: !!cfg.tee, rows, total, recordedFrom, held: sealedHeld(readTrips(log), windowMs(since)) }) : [];
    // What holding $OREY did on this node alone, from its own log: a week unless --since says otherwise, and nothing
    // read from the chain.
    if (has('holder')) {
      const holderSince = has('since') ? since : '7d';
      const served = readTrips(log);
      const answers = summarize(served, 'model', windowMs(holderSince)).total.answers;
      const lines = holderNodeLines(served, windowMs(holderSince));
      if (!answers) return console.log(`No answers served in the last ${holderSince}. The node logs each answer to ${log}.`);
      if (!lines.length) return console.log(holderNodeNoneLine(cfg.name, holderSince, answers));
      return console.log([holderNodeHeader(cfg.name, holderSince, answers), ...lines].join('\n'));
    }
    // What has already landed in the wallet: the listing on chain counts every payout and what they settled.
    const onChain = async (): Promise<{ payouts: number; settled: string } | null> => {
      try {
        const authority = cfg.authority ? new PublicKey(cfg.authority) : loadKeypair(expand(cfg.wallet ?? `${expand(cfg.dataDir ?? home('provider'))}/wallet.json`)).publicKey;
        const listing = await rpcConnection(cfg.rpcUrl ?? rpc()).getAccountInfo(pda.provider(authority));
        if (!listing) return null;
        const p = decodeProvider(listing.data);
        return { payouts: Number(p.redeems), settled: usd(p.settled) };
      } catch {
        // The log stands on its own; the chain is added when the listing can be read.
        return null;
      }
    };
    const landed = async () => {
      const c = await onChain();
      if (c) console.log(`on chain: ${c.payouts} payout${c.payouts === 1 ? '' : 's'} to your wallet so far, $${c.settled} settled`);
    };
    const payoutsPath = `${expand(cfg.dataDir ?? home('provider'))}/payouts.jsonl`;
    // When the rest reaches the wallet: asked of the node running on this computer, with the key in its folder.
    const nextOut = async () => {
      const key = (() => {
        try {
          return readFileSync(`${expand(cfg.dataDir ?? home('provider'))}/console.key`, 'utf8').trim();
        } catch {
          return '';
        }
      })();
      const own = /^[0-9a-f]{32}$/.test(key) ? await readOwnStatus(cfg.listen, key).catch(() => null) : null;
      const said = nextPayoutSentence(own?.nextPayout);
      if (said) console.log(`next payout: ${said.charAt(0).toLowerCase()}${said.slice(1)}`);
    };
    // The books day by day: what each UTC day billed and what it paid out to the wallet, a week unless --since says.
    // By month, the same days added up by UTC calendar month, a year unless --since says.
    if (flag('by') === 'day' || flag('by') === 'month') {
      const unit = flag('by') as 'day' | 'month';
      const window = has('since') ? since : unit === 'day' ? '7d' : '365d';
      const byDay = booksByDay(readTrips(log), readPayouts(`${expand(cfg.dataDir ?? home('provider'))}/payouts.jsonl`), windowMs(window), Date.now(), readDays(`${expand(cfg.dataDir ?? home('provider'))}/days.jsonl`));
      const days = unit === 'day' ? byDay : booksByMonth(byDay);
      // The rows alone, for a spreadsheet: nothing else is printed, so it can go straight to a file.
      if (has('csv')) return console.log(booksByDayCsv(days, unit));
      // The same books for a script, with what the chain says has landed.
      if (has('json')) {
        const row = (r: { day: string; answers: number; billed: bigint; payouts: number; paid: bigint }) => ({ [unit]: r.day, answers: r.answers, billed: usd(r.billed), payouts: r.payouts, paidOut: usd(r.paid) });
        return console.log(JSON.stringify({ since: window, by: unit, rows: days.rows.map(row), total: { answers: days.total.answers, billed: usd(days.total.billed), payouts: days.total.payouts, paidOut: usd(days.total.paid) }, onChain: await onChain() }, null, 2));
      }
      if (!days.rows.length) console.log(`Nothing served or paid out in the last ${window}. The node logs each answer to ${log}.`);
      else console.log([`"${cfg.name}", last ${window}, by ${unit} (UTC): billed from its log of answers, paid out from the payouts it keeps`, ...booksByDayLines(days, unit)].join('\n'));
      await landed();
      return nextOut();
    }
    // Everything this command says, for a script: the rows, the answers at the holder price, what reached the wallet in
    // the window, how routers paid, and what the chain says has landed.
    if (has('json')) {
      const served = readTrips(log);
      const out = readPayouts(payoutsPath).filter((p) => Date.now() - p.at <= windowMs(since)).sort((a, b) => b.at - a.at);
      const held = heldSaved(served, windowMs(since));
      return console.log(JSON.stringify({
        since, by: label,
        rows: rows.map((r) => ({ key: r.key, answers: r.answers, inputTokens: r.inputTokens, outputTokens: r.outputTokens, billed: usd(r.units) })),
        ...(bySealed ? { sealing: { inEnclave: !!cfg.tee, recordedFrom: recordedFrom === null ? null : new Date(recordedFrom).toISOString(), said: sealedSaid } } : {}),
        total: { answers: total.answers, inputTokens: total.inputTokens, outputTokens: total.outputTokens, billed: usd(total.units) },
        holders: { answers: held.answers, underList: usd(held.units), off: held.offs },
        paidOut: { payouts: out.length, usd: usd(out.reduce((a, p) => a + BigInt(p.units), 0n)), lastTx: out[0]?.tx ?? null },
        paidInside: paidInside(served, windowMs(since)),
        onChain: await onChain(),
      }, null, 2));
    }
    if (!total.answers) {
      console.log(`No answers served in the last ${since}. The node logs each answer to ${log}.`);
      await landed();
      return nextOut();
    }
    console.log(`"${cfg.name}", last ${since}, by ${label} (billed; routers sign the lower of the bill and their own math)`);
    // What reached the wallet in the same window, from the payouts this node keeps beside its log.
    const paidOut = paidOutLine(readPayouts(`${expand(cfg.dataDir ?? home('provider'))}/payouts.jsonl`), windowMs(since), since);
    // An image model's row says how many pictures it sold and what each came to, from its 1,000 output tokens an image.
    const isImageRow = (key: string) => (byKind ? key === 'image' : by === 'model' && cfg.models.find((m) => m.id === key)?.kind === 'image');
    const imagesNote = (r: { key: string; outputTokens: number; units: bigint }) => {
      const n = isImageRow(r.key) ? Math.floor(r.outputTokens / IMAGE_TOKENS) : 0;
      return n ? `  (${n.toLocaleString('en-US')} image${n === 1 ? '' : 's'}, $${usd(r.units / BigInt(n))} each)` : '';
    };
    for (const r of [...rows, total]) console.log(`${r.key.padEnd(24)} ${String(r.answers).padStart(7)} ${r.answers === 1 ? 'answer ' : 'answers'}  ${r.inputTokens.toLocaleString('en-US').padStart(10)} in  ${r.outputTokens.toLocaleString('en-US').padStart(9)} out  ${`$${usd(r.units)}`.padStart(11)}${r === total ? '' : imagesNote(r)}`);
    for (const l of sealedSaid) console.log(l);
    // How many of these answers went at the holder price, and what that came to below the list prices.
    const given = heldGivenLine(heldSaved(readTrips(log), windowMs(since)), total.answers);
    const earnedHere = lanSpend(readTrips(log), windowMs(since));
    if (earnedHere.answers) console.log(lanEarnedSentence(earnedHere.answers, usd(earnedHere.units), total.answers, lanHeld(readTrips(log), windowMs(since)), usd(lanHeldSaved(readTrips(log), windowMs(since)))));
    if (given) console.log(given);
    if (heldOnly(readTrips(log), windowMs(since))) console.log(heldOnlyNodeLine(heldOnly(readTrips(log), windowMs(since))));
    if (firstWindowAnswers(readTrips(log), windowMs(since))) console.log(firstWindowNodeLine(firstWindowAnswers(readTrips(log), windowMs(since))));
    if (wentAhead(readTrips(log), windowMs(since)).answers) console.log(wentAheadNodeLine(wentAhead(readTrips(log), windowMs(since))));
    if (keptSlotAnswers(readTrips(log), windowMs(since))) console.log(keptSlotNodeLine(keptSlotAnswers(readTrips(log), windowMs(since))));
    if (placeResumedAnswers(readTrips(log), windowMs(since))) console.log(placeResumedNodeLine(placeResumedAnswers(readTrips(log), windowMs(since))));
    if (holderAskedSpend(readTrips(log), windowMs(since)).answers) console.log(holderAskedNodeLine(holderAskedSpend(readTrips(log), windowMs(since)).answers));
    if (tiebreakAnswers(readTrips(log), windowMs(since))) console.log(tiebreakNodeLine(tiebreakAnswers(readTrips(log), windowMs(since))));
    if (roomierAnswers(readTrips(log), windowMs(since))) console.log(roomierNodeLine(roomierAnswers(readTrips(log), windowMs(since))));
    if (longerAnswers(readTrips(log), windowMs(since))) console.log(longerNodeLine(longerAnswers(readTrips(log), windowMs(since))));
    if (paidOut) console.log(paidOut);
    await landed();
    await nextOut();
    // How routers paid: inside the seal, or with the channel named in headers this node's host can read.
    const paid = paidInside(readTrips(log), windowMs(since));
    console.log(`paid inside the seal: ${paidInsideLine(paid) || '0 of 0 answers'}`);
    return;
  }
  const saying = (n: ProviderNode) => {
    if (inWindow()) n.log = (line, short) => (short === null ? undefined : short ? sayRow(...short) : console.log(line));
    return n;
  };
  let node = saying(new ProviderNode(cfg));
  // Each payout this node kept, next to what the chain's record of its transaction says reached the wallet: the books
  // checked against the chain, one transaction lookup per payout shown.
  if (sub === 'payouts') {
    const kept = readPayouts(`${node.dir}/payouts.jsonl`).sort((a, b) => b.at - a.at);
    const last = Math.min(50, Math.max(1, Math.floor(Number(flag('last', '5')) || 5)));
    const shown = kept.slice(0, last);
    const wallet = node.authority.toBase58(), mint = node.mint.toBase58();
    const rows = await checkPayouts(node.conn, shown, wallet, mint);
    if (has('csv')) return console.log(payoutsCsv(rows));
    if (has('json')) return console.log(JSON.stringify({ name: cfg.name, wallet, kept: kept.length, payouts: rows.map(({ p, chain }) => ({ ...p, chain: chain ? { state: chain.state, units: chain.state === 'landed' ? chain.units.toString() : null } : null })) }, null, 2));
    const lines = payoutCheckLines(cfg.name, rows, kept.length);
    if (rows.some((r) => r.chain && !(r.chain.state === 'landed' && r.chain.units === BigInt(r.p.units)))) process.exitCode = 1;
    return console.log(lines.join('\n'));
  }
  // Every voucher this node holds, checked against its channel on chain the way the program checks a redeem: one read
  // of all the channels, no transaction, nothing paid.
  if (sub === 'vouchers') {
    const ledgerFile = `${node.dir}/ledger.json`;
    const ledger = existsSync(ledgerFile) ? (JSON.parse(readFileSync(ledgerFile, 'utf8')) as Record<string, { best?: string }>) : {};
    const addresses = Object.keys(ledger).filter((a) => ledger[a].best);
    const accounts = new Map<string, ChannelAccount | null>();
    for (let i = 0; i < addresses.length; i += 100) {
      const part = addresses.slice(i, i + 100);
      const infos = await node.conn.getMultipleAccountsInfo(part.map((a) => new PublicKey(a)));
      part.forEach((a, k) => accounts.set(a, infos[k] ? decodeChannel(infos[k]!.data) : null));
    }
    const rows = checkVouchers(ledger, accounts, node.pda);
    if (rows.some((r) => r.problem && r.signed !== null)) process.exitCode = 1;
    if (has('json')) return console.log(JSON.stringify({ name: cfg.name, vouchers: rows.map((r) => ({ channel: r.channel, signedFor: usd(r.cumulative), deposit: r.deposit === null ? null : usd(r.deposit), settled: r.settled === null ? null : usd(r.settled), signatureGood: r.signed, redeemable: usd(r.pays), closingAt: r.closingAt === null ? null : new Date(r.closingAt * 1000).toISOString(), problem: r.problem ?? null })), redeemable: usd(rows.reduce((a, r) => a + r.pays, 0n)) }, null, 2));
    return console.log(renderVouchers(cfg.name, rows));
  }
  // The console's address with its key, from this node's folder: for an operator whose start output is gone.
  if (sub === 'console') return console.log(`http://127.0.0.1:${cfg.listen}/?key=${node.consoleKey()}`);
  // What the console shows, in a terminal: for a node on a server with no browser. Read from the running node.
  if (sub === 'status') {
    const s = await readOwnStatus(cfg.listen, node.consoleKey());
    if (!s) {
      process.exitCode = 1;
      return console.log(`no node is answering on 127.0.0.1:${cfg.listen}. Start it with: ${CLI} provider start --config ${cfgPath}`);
    }
    const unsigned = s.channels.reduce((n, c) => n + c.unsigned, 0);
    // Where the listing stands on chain: a node edited and not listed again gets no routers and no error.
    const onChain = await node.conn.getAccountInfo(node.pda).then((i) => (i ? decodeProvider(i.data) : null)).catch(() => undefined);
    const listing = onChain === undefined ? null : listingState(onChain, { manifestHash: node.manifestHash, runningHash: s.manifestHash ? Buffer.from(s.manifestHash, 'hex') : null, nextHash: s.nextHash ? Buffer.from(s.nextHash, 'hex') : null, publicUrl: cfg.publicUrl });
    // The last day from the node's own log of answers: a restart resets the count since start, not this.
    const day = await readOwnDay(cfg.listen, node.consoleKey());
    // And this UTC month so far, from the node's books: what it billed and what was paid out to the wallet.
    const month = await readOwnMonth(cfg.listen, node.consoleKey());
    // The fee money, before it is a problem: every payout is one transaction the node key pays for.
    const lamports = await node.conn.getBalance(node.node.publicKey).catch(() => null);
    // The first payout to a wallet with no USDC account opens it, at the key's cost: counted before the payouts.
    const openingRent = lamports === null ? null : await node.payoutAccountRent();
    const payoutsLeft = lamports === null ? null : Math.floor(Math.max(0, lamports - (openingRent ?? 0)) / REDEEM_FEE_LAMPORTS);
    // When it last answered: a node that stopped getting work shows it here before anywhere else.
    const lastAt = s.recent?.[0]?.at ?? null;
    const ago = (ms: number) => (ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 3_600_000)} h`);
    // Which release the node runs: one started before an update keeps the old code until it is started again.
    const behind = releaseLine(s.version, NODE_VERSION, `${CLI} provider start --config ${cfgPath}`);
    // What the node holds in its own folder, every line read: the same count as provider check, no read of the chain.
    const kept = nodeKept(node.dir);
    if (has('json')) return console.log(JSON.stringify({ name: s.name, provider: s.provider, version: s.version ?? null, installed: NODE_VERSION, answers: s.answers, signed: s.signed, redeemed: s.redeemed, waiting: s.waiting, payoutFailed: s.payoutFailed ?? null, listing, reach: s.reach ?? null, turnsAway: s.turnsAway ?? [], slept: s.slept ? { from: new Date(s.slept.from).toISOString(), to: new Date(s.slept.to).toISOString(), minutes: Math.round(s.slept.ms / 60_000) } : null, day: day ? { answers: day.answers, billed: day.usd, paced: day.paced ?? 0, ...(day.kinds ? { kinds: day.kinds.map((k) => ({ kind: k.key, answers: k.answers, billed: k.usd })) } : {}) } : null, month: month ? { month: month.day, answers: month.answers, billed: month.billed, payouts: month.payouts, paidOut: month.paid } : null, payouts: s.payouts ?? null, wallet: s.wallet ? { held: usd(BigInt(s.wallet.units)), afterTx: s.wallet.tx, at: new Date(s.wallet.at).toISOString() } : null, lan: s.lan ?? null, knows: s.knows ?? null, weights: s.weights ?? null, sealedOnly: s.sealedOnly ?? null, enclaveAnswers: s.enclaveAnswers ?? null, privateByModel: s.privateByModel ?? null, notify: s.notify ? { host: s.notify.host, last: s.notify.last ? { at: new Date(s.notify.last.at).toISOString(), what: s.notify.last.what, status: s.notify.last.status } : null } : null, slots: s.slots ?? null, channels: s.channels.length, unsignedAnswers: unsigned, feeLamports: lamports, payoutsLeft, opensUsdcAccount: openingRent !== null, lastAnswerAt: lastAt === null ? null : new Date(lastAt).toISOString(), begins: s.begins ?? [], noTools: s.noTools ?? [], kept: keptJson(kept) }, null, 2));
    const fees = lamports === null ? 'the RPC did not answer' : feesLine({ lamports, openingRent, nodeKey: node.node.publicKey.toBase58() });
    return console.log([
      `${s.name}  ·  listing ${s.provider}${s.version ? `  ·  orrery-node ${s.version}` : ''}`,
      ...(behind ? [behind] : []),
      ...(listing ? [listingLine(listing, { config: cfgPath, endpoint: onChain?.endpoint, page: nodePage(node) })] : []),
      `  answers since start   ${s.answers}`,
      ...(s.firstAnswer ? [firstAnswerLine(s.firstAnswer)] : s.unpaid ? [unpaidLine(s.provider)] : []),
      ...(day ? [dayLine(day)] : []),
      ...(kindsLine(day?.kinds) ? [kindsLine(day?.kinds)!] : []),
      ...(month ? [monthLine(month)] : []),
      `  signed to you         $${s.signed}`,
      `  redeemed on chain     $${s.redeemed}`,
      `  waiting to redeem     $${s.waiting}${s.nextPayout ? nextPayoutHint(s.nextPayout, cfgPath) : payoutHint(s.waiting, cfg.redeem?.minUnits ?? REDEEM_MIN_UNITS, cfg.redeem?.everySecs ?? 60, cfgPath, !(await node.paidOutBefore()))}`,
      // When money last landed in the wallet, and what the last day came to: kept by the node, so a restart keeps it.
      ...(s.payoutFailed ? [`  ${payoutFailedSentence(s.payoutFailed)}`] : []),
      ...(s.payouts === undefined ? [] : payoutLines(s.payouts, Date.now(), !s.payouts && (await node.paidOutBefore()))),
      ...(s.wallet ? [walletLine(s.wallet)] : []),
      ...(s.notify ? [noticeLine(s.notify.host, s.notify.last)] : []),
      ...(s.lan ? [announceLine(s.lan)] : []),
      ...(s.through ? [throughLine(s.through)] : []),
      ...(s.carry ? carryLines(s.carry) : []),
      ...(listensOnlyStatusLine(s.lan) ? [listensOnlyStatusLine(s.lan)!] : []),
      ...(lanAnsweredLine(s.lan) ? [lanAnsweredLine(s.lan)!] : []),
      ...(lanLeaningLine(s.lan) ? [lanLeaningLine(s.lan)!] : []),
      ...(nodeOffersSentence(s.forHolders) ? [`  for $OREY holders     ${nodeOffersSentence(s.forHolders)}`] : []),
      ...(holderFirstLine(s.holdersOnly) ? [holderFirstLine(s.holdersOnly)!] : []),
      ...(holdersFirstWindowSentence(s.holdersFirst, Date.now()) ? [`  holders first         ${holdersFirstWindowSentence(s.holdersFirst, Date.now())}`] : []),
      ...(holderHoursCountSentence(s.holderHours) ? [`  holder hours          ${holderHoursCountSentence(s.holderHours)}`] : []),
      ...(lanLastAskedLine(s.lan) ? [lanLastAskedLine(s.lan)!] : []),
      ...(knowsSentence(s.knows) ? [`  names nodes           ${knowsSentence(s.knows)}`] : []),
      ...(s.weights?.line ? [`  weights               ${s.weights.line}`] : []),
      ...(claimStateSentence(s.claim, Date.now()) ? [`  enclave claim         ${claimStateSentence(s.claim, Date.now())}`] : []),
      ...(heldKeySentence(s.heldKey, s.claim) ? [`  holds key             ${heldKeySentence(s.heldKey, s.claim)}`] : []),
      ...(sealedOnlyStatusSentence(s.sealedOnly) ? [`  sealed only           ${sealedOnlyStatusSentence(s.sealedOnly)}`] : []),
      ...(paymentInsideOnlyStatusSentence(s.paymentInsideOnly) ? [`  payment inside only   ${paymentInsideOnlyStatusSentence(s.paymentInsideOnly)}`] : []),
      ...(enclaveKeySentence(s.enclaveKeyMisses, Date.now(), s.claim) ? [`  enclave key           ${enclaveKeySentence(s.enclaveKeyMisses, Date.now(), s.claim)}`] : []),
      ...(sealedPathStatusSentence(s.sealedPath) ? [`  sealed prompts        ${sealedPathStatusSentence(s.sealedPath)}`] : []),
      ...(keyRestStatusSentence(s.keyRest) ? [`  key kept              ${keyRestStatusSentence(s.keyRest)}`] : []),
      ...(s.enclaveReads ? [enclaveReadLine(s.enclaveReads)] : []),
      ...(enclaveAnswersSentence(s.enclaveAnswers) ? [`  private               ${enclaveAnswersSentence(s.enclaveAnswers)}`] : []),
      ...(privateByModelSentence(s.privateByModel) ? [`  private by model      ${privateByModelSentence(s.privateByModel)}`] : []),
      ...(privateFilesStatusSentence(s.privateFiles) ? [`  private files         ${privateFilesStatusSentence(s.privateFiles)}`] : []),
      ...(s.slots ? [slotsLine(s.slots)] : []),
      ...(s.walletCap ? [walletCapLine(s.walletCap)] : []),
      `  channels            ${s.channels.length}${unsigned ? `  (${unsigned} answer${unsigned === 1 ? '' : 's'} not signed for yet)` : ''}`,
      `  last answer           ${lastAt === null ? 'none since start' : `${ago(Date.now() - lastAt)} ago (${new Date(lastAt).toISOString().slice(11, 19)} UTC)`}`,
      ...(beginsLine(s.begins) ? [beginsLine(s.begins)!] : []),
      ...(noToolsLine(s.noTools) ? [noToolsLine(s.noTools)!] : []),
      ...(turnsAwayLine(s.turnsAway) ? [turnsAwayLine(s.turnsAway)!] : []),
      ...(keptStatusLine(kept) ? [keptStatusLine(kept)!] : []),
      ...(s.reach ? [reachLine(s.reach, cfgPath)] : []),
      ...(s.slept ? [sleptLine(s.slept)] : []),
      // What the model server turned away, from the node's own record of it: the log says each one as it happens.
      ...(s.refused ? [`  model server refused  ${refusedText(s.refused as Parameters<typeof refusedText>[0])}`] : []),
      `  fees                  ${fees}`,
    ].join('\n'));
  }
  if (cfg.burn) {
    // A pledge needs the wallet on this machine: the buy and the burn are the wallet's own transactions.
    if (!cfg.wallet && !flag('wallet')) throw new Error('a burn pledge needs the provider wallet on this machine ("wallet" in provider.json or --wallet): the buy and the burn are signed by it');
    const w = loadKeypair(expand(flag('wallet', cfg.wallet)!));
    const conn = rpcConnection(cfg.rpcUrl ?? rpc());
    const cfgInfo = await conn.getAccountInfo(pda.config());
    const token = cfgInfo ? decodeConfig(cfgInfo.data).bondMint : PublicKey.default;
    if (token.equals(PublicKey.default)) throw new Error('the network token is not set on this program yet, so there is nothing to buy and burn');
    const tokenInfo = await conn.getParsedAccountInfo(token);
    const decimals = (tokenInfo.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined)?.parsed?.info?.decimals ?? 6;
    const tokenProgram = tokenInfo.value?.owner;
    node.burnHooks = { swap: jupiterSwapper(conn, w, new PublicKey(cfg.settleMint), token, { tokenProgram }), burn: splBurner(conn, w, token, decimals, tokenProgram), fate: fateOn(conn, w.publicKey, new PublicKey(cfg.settleMint), token) };
    if (sub === 'burn') {
      // orrery provider burn --config provider.json [--yes]: what the pledge owes now, and with --yes, buy and burn it.
      const acct = await conn.getAccountInfo(node.pda);
      const redeemed = acct ? decodeProvider(acct.data).settled : 0n;
      const book = loadBook(`${expand(cfg.dataDir ?? home('provider'))}/burns.json`);
      const due = burnDue(redeemed, cfg.burn.share, book.spent);
      console.log(`"${cfg.name}" pledged ${cfg.burn.share / 100}% of what it redeems`);
      console.log(`  redeemed on chain   $${usd(redeemed)}`);
      console.log(`  spent on burns      $${usd(book.spent)} in ${book.receipts.length} buy${book.receipts.length === 1 ? '' : 's'}`);
      console.log(`  due now             $${usd(due)}${due < BigInt(cfg.burn.minUnits ?? 10_000) ? `  (below the smallest buy, $${usd(BigInt(cfg.burn.minUnits ?? 10_000))}; it waits)` : ''}`);
      if (due > 0n) {
        const q = await jupQuote(cfg.settleMint, token.toBase58(), due).catch((e: Error) => e);
        console.log(q instanceof Error ? `  market              ${q.message}` : `  market              a route with ${q.routePlan.length} hop${q.routePlan.length === 1 ? '' : 's'} is open for that amount`);
      }
      if (!has('yes')) return console.log('  nothing was sent. Run again with --yes to buy and burn what is due.');
      const r = await node.burnDue();
      return console.log(r ? `  bought and burned ${r.burned} token units for $${usd(BigInt(r.usdc))}\n  buy  ${r.swapTx}\n  burn ${r.burnTx}` : '  nothing was burned.');
    }
  } else if (sub === 'burn') throw new Error('this provider.json has no "burn": { "share": … } pledge');
  if (sub === 'check') {
    const lines = await providerCheck(node);
    // The exit code says whether the node is ready, in either form: a monitor running --json reads it too.
    process.exitCode = lines.some((l) => l.ok === false) ? 1 : 0;
    if (has('json')) return console.log(JSON.stringify(lines, null, 2));
    console.log(renderCheck(cfg.name, lines));
    console.log(nextStep(lines, { config: cfgPath, publicUrl: cfg.publicUrl, nodeKey: node.node.publicKey.toBase58(), localCluster: privateAddress(node.conn.rpcEndpoint), firstPayout: !(await node.paidOutBefore()), everySecs: cfg.redeem?.everySecs ?? 60, ...walletWhere(cfg) }));
    const tip = outsideTip(lines, { publicUrl: cfg.publicUrl, localCluster: privateAddress(node.conn.rpcEndpoint) });
    if (tip) console.log(tip);
    return;
  }
  if (sub === 'start') {
    // `orrery join` lists the node too: whose listing it would be is settled before anything is up.
    let act: 'list' | 'update' | 'none' = 'none';
    if (joining) {
      const acct = await node.conn.getAccountInfo(node.pda), on = acct ? decodeProvider(acct.data) : null;
      const to = joinListing(on ? { nodeKey: on.nodeKey.toBase58() } : null, listingState(on, { manifestHash: node.manifestHash, publicUrl: cfg.publicUrl }), { nodeKey: node.node.publicKey.toBase58(), wallet: node.authority.toBase58() });
      if ('problem' in to) throw new Error(to.problem);
      act = to.act;
      // The folder it was copied from may still be running: asked at the listed address, when nothing here answers for it.
      const health = (url: string) => fetchNode(url, { timeoutMs: 5_000, headers: { 'x-orrery-own-check': '1' } }).then((r) => (r.ok ? r.json() as Promise<{ provider?: unknown }> : null));
      if (on?.active && !(await answersHere(cfg.listen)) && (await runsElsewhere({ endpoint: on.endpoint, listing: node.pda.toBase58(), health, everyMs: privateAddress(node.conn.rpcEndpoint) ? 200 : undefined }))) {
        if (!process.env[BY_COMPUTER]) throw new Error(elsewhereLine(typed()));
        console.log(elsewhereLog(typed()));
        await new Promise(() => setInterval(() => undefined, 3_600_000));
      }
    } else {
      // New prices the listing does not name yet: this node sells by the listed ones until its wallet signs them.
      const on = await node.conn.getAccountInfo(node.pda).then((a) => (a ? decodeProvider(a.data) : null)).catch(() => null);
      const old = standing(node, on, (c) => new ProviderNode(c));
      if (old) {
        const next = { hash: node.manifestHash.toString('hex'), bytes: node.manifestBytes }, burns = node.burnHooks;
        node = saying(old);
        node.next = next;
        node.burnHooks = burns;
        const relist = new Relist({
          want: next.hash,
          named: async () => { const a = await node.conn.getAccountInfo(node.pda); return a ? Buffer.from(decodeProvider(a.data).manifestHash).toString('hex') : null; },
          go: async () => {
            await node.handOver();
            node = saying(new ProviderNode(cfg));
            node.burnHooks = burns;
            await node.listen();
            keepList(node.dir, next.hash, cfg);
            console.log(SWITCHED);
          },
          ...(privateAddress(node.conn.rpcEndpoint) ? { everyMs: 1_000, restMs: 250 } : {}),
        }).start();
        node.nextAsked = () => void relist.look();
        for (const l of waitingLines({ config: cfgPath, page: nodePage(node) })) console.log(l);
      } else if (on && node.manifestHash.equals(on.manifestHash)) keepList(node.dir, node.manifestHash.toString('hex'), cfg);
    }
    await node.listen();
    // The node finishes the answers it is giving and takes the signature for each before it goes.
    onStop(async () => {
      const n = node.toFinish();
      if (n) console.log(finishingLine(n));
      console.log(stoppedLine(await node.drain(), node.toPayOut(), `${CLI} provider redeem --config ${cfgPath}`));
    });
    if (!inWindow()) console.log(`${NAME} provider "${cfg.name}" on :${cfg.listen}  ·  listing ${node.pda.toBase58()}  ·  ${node.cfg.models.length + (node.behind?.offers.length ?? 0)} models  ·  manifest ${node.manifestHash.toString('hex').slice(0, 12)}…`);
    if (!inWindow()) console.log(consoleLine(cfg.listen, node.consoleKey(), !!process.stdout.isTTY, cfgPath));
    const awake = keepAwake(cfg.keepAwake);
    if (awake && !inWindow()) console.log(awake);
    let ask: string | undefined;
    if (joining) {
      const mover = joinMover(node, cfg);
      if (mover) mover.listed = act === 'none';
      ask = await joinList(node, cfg, act, cfgPath, !!awake);
      keepList(node.dir, node.manifestHash.toString('hex'), cfg);
      if (mover) mover.listed = true;
      if (has('always-on')) {
        mover?.stop();
        return handOver(node, cfg, cfgPath);
      }
    }
    // Once it is up, the one thing left before it earns: a node that is not listed yet would otherwise wait in silence.
    void node.throughUp(8_000).then(() => providerCheck(node)).then(async (lines) => {
      const localCluster = privateAddress(node.conn.rpcEndpoint);
      const next = nextStep(lines, { config: cfgPath, publicUrl: cfg.publicUrl, nodeKey: node.node.publicKey.toBase58(), running: true, localCluster, firstPayout: !(await node.paidOutBefore()), everySecs: cfg.redeem?.everySecs ?? 60, ...walletWhere(cfg) });
      console.log(inWindow() && next.startsWith('ready to earn') ? readyText(cfg.name, ask, inkOf(process.env)) : next);
      const tip = outsideTip(lines, { publicUrl: cfg.publicUrl, running: true, localCluster });
      if (tip) console.log(tip);
    }).catch(() => undefined);
    return;
  }
  if (sub === 'register') {
    const walletPath = expand(flag('wallet', cfg.wallet ?? '')!);
    if (!walletPath || !existsSync(walletPath)) throw new Error(walletPath ? `there is no keypair at ${walletPath}. Pass --wallet <keypair.json>: the wallet this node is listed under signs this one transaction` : 'pass --wallet <keypair.json>: the wallet this node is listed under signs this one transaction');
    const w = loadKeypair(walletPath);
    if (!w.publicKey.equals(node.authority)) throw new Error('the wallet does not match the config authority');
    // --fund-key [sol]: the same transaction sends the node's key its fee money, so a new operator funds one address.
    const fundAt = argv.indexOf('--fund-key');
    const fund = fundAt < 0 ? 0 : fundKeyLamports(argv[fundAt + 1] && !argv[fundAt + 1].startsWith('--') ? argv[fundAt + 1] : undefined);
    const exists = await node.conn.getAccountInfo(node.pda);
    // Nothing is sent when it cannot work or would be wasted: the wallet cannot pay, or the address is the placeholder.
    const problem = registerProblem({ publicUrl: cfg.publicUrl, exists: !!exists, lamports: await node.conn.getBalance(w.publicKey), rent: exists ? 0 : await node.conn.getMinimumBalanceForRentExemption(LISTING_BYTES), wallet: w.publicKey.toBase58(), fund, keep: await node.conn.getMinimumBalanceForRentExemption(0), localCluster: privateAddress(node.conn.rpcEndpoint), privateOk: has('private-address') });
    if (problem) throw new Error(problem);
    const ix = exists ? node.updateInstruction(w.publicKey) : node.registerInstruction(w.publicKey);
    const tx = new Transaction().add(ix);
    if (fund) tx.add(SystemProgram.transfer({ fromPubkey: w.publicKey, toPubkey: node.node.publicKey, lamports: fund }));
    const sig = await sendOne(node.conn, tx, [w]);
    console.log(`${exists ? 'updated' : 'listed'} ${node.pda.toBase58()}  tx ${sig}`);
    if (fund) {
      const opens = (await node.conn.getAccountInfo(pda.ata(w.publicKey, node.mint)).catch(() => undefined)) === null ? await node.conn.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_BYTES).catch(() => null) : null;
      console.log(fundKeyNote(fund, node.node.publicKey.toBase58(), opens));
    }
    console.log(`next: ${CLI} provider check --config ${cfgPath} says what is left before it earns`);
    const ask = exists ? null : node.askFirst();
    if (ask) console.log(`once it is ready, ${ask}`);
    return;
  }
  if (sub === 'attest') {
    // The listing as it stands, read once, so a claim that changes the enclave image says what that does at routers.
    const before = await node.conn.getAccountInfo(node.pda);
    const changed = node.claimImageChange(before ? decodeProvider(before.data) : null);
    const sig = await sendOne(node.conn, new Transaction().add(node.attestInstruction()), [node.node]);
    console.log(`enclave claim posted  tx ${sig}`);
    if (changed) console.log(changed);
    return;
  }
  if (sub === 'redeem') {
    // Every channel now, whatever the minimum. A round the chain refused is said as such, never as nothing to redeem.
    const done = await node.redeemDue(1n);
    const failed = node.payoutFailure();
    if (failed) process.exitCode = 1;
    const lines = done.some((d) => d.amount > 0n) || !failed ? redeemLines(done, node.authority.toBase58()) : [];
    return console.log([...lines, ...(failed ? [payoutFailedSentence(failed)] : [])].join('\n'));
  }
  if (sub === 'show') {
    const info = await node.conn.getAccountInfo(node.pda);
    if (!info) return console.log('not listed');
    const p = decodeProvider(info.data);
    console.log({ ...p, authority: p.authority.toBase58(), nodeKey: p.nodeKey.toBase58() });
    return;
  }
  throw new Error(`unknown provider command ${sub}`);
}

/** A node's own page, where its wallet can sign a new price list; null on a chain of this computer's own. */
const nodePage = (n: ProviderNode) => (privateAddress(n.conn.rpcEndpoint) ? null : pageOf(n.pda.toBase58()));

/** A node to read the keys, the address and the books of, not to run: it needs neither the key of the model server, which
 * may be set in another terminal only, nor an enclave report. */
const booksOf = (cfg: ProviderConfig) => new ProviderNode({ ...cfg, upstream: { ...cfg.upstream, apiKeyEnv: undefined }, tee: undefined });

/** Asks before something that cannot be taken back. `--yes` answers it, and a script has to say it. */
async function sure(question: string, unasked: string): Promise<boolean> {
  if (has('yes')) return true;
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error(unasked);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const said = await rl.question(`${question} (y/N): `).finally(() => rl.close());
  return /^y(es)?$/i.test(said.trim());
}

/** Reading Solana, or the sentence that says it could not be. The RPC is named without its path: its address often has a
 * key in it. */
const reading = (rpcUrl: string, after: string) => <T>(p: Promise<T>) => p.catch((e: Error) => { throw new Error(`Solana could not be read through ${new URL(rpcUrl).host} (${e.message.split('\n')[0]}). ${after}`); });

/** `orrery leave`: this node goes off the list, finishes what it is doing and is paid for it. */
async function leave() {
  const { on, same, wasAt } = keptNode();
  const config = flag('config', same ? wasAt! : home('provider.json'))!, at = resolvePath(expand(config));
  if (!existsSync(at)) throw new Error(`no node is set up here: there is no ${config}. --config <provider.json> names another`);
  const cfg = readProviderConfig(at, config, CLI);
  cfg.rpcUrl = flag('rpc', process.env.ORRERY_RPC_URL ?? cfg.rpcUrl) ?? cfg.rpcUrl;
  const node = booksOf(cfg), conn = node.conn, asked = reading(conn.rpcEndpoint, 'Nothing was changed');
  const walletPath = expand(flag('wallet') ?? (process.env.ORRERY_WALLET || cfg.wallet || home('wallet.json')));
  if (!existsSync(walletPath)) throw new Error(`there is no wallet at ${walletPath}. The one this node is listed under signs for closing its listing: --wallet <file> names it`);
  const w = loadKeypair(walletPath), wallet = w.publicKey.toBase58();
  if (!w.publicKey.equals(node.authority)) throw new Error(`the wallet at ${walletPath} is not the one this node is listed under, ${node.authority.toBase58()}`);
  const [[acct, inWallet, onKey], keep] = await asked(Promise.all([conn.getMultipleAccountsInfo([node.pda, w.publicKey, node.node.publicKey]), conn.getMinimumBalanceForRentExemption(0)]));
  const runs: Runs = on && same ? 'kept' : (await nodeAnswers(at)) ? 'elsewhere' : 'no';
  const now: Standing = { listing: !acct ? 'none' : decodeProvider(acct.data).active ? 'open' : 'closed', runs, waiting: node.toPayOut() };
  if (hasLeft(now)) return console.log(`"${cfg.name}" is off the network already: it is not listed, it is not running here, and nothing signed to it waits. ${typed()} join brings it back`);
  const have = inWallet?.lamports ?? 0, close = () => closing({ wallet: w.publicKey, nodeKey: node.node.publicKey, inWallet: have, onKey: onKey?.lamports ?? 0, keep }), open = now.listing === 'open', by = open ? close()?.by : undefined;
  if (open && !by) throw new Error(cannotClose(wallet, have, keep));
  console.log(leaveLines(cfg.name, node.pda.toBase58(), now).join('\n'));
  if (!(await sure('leave?', 'nothing was changed: add --yes to leave without being asked'))) return console.log('nothing was changed');
  if (open) console.log(`closed: routers read the list again within a minute, and send it nothing new  tx ${await sendFresh(conn, () => close()!.tx, by === 'key' ? [node.node, w] : [w])}`);
  if (runs === 'kept') {
    await alwaysOff(onComputer());
    await gone(at);
    console.log('stopped: it finished its answers, and no longer starts with this computer');
  } else if (runs === 'elsewhere') {
    console.log(STOP_IT);
    while (await nodeAnswers(at)) await new Promise((r) => setTimeout(r, 500));
    console.log('stopped');
  }
  // Its books as it left them: read again, since it was signed to until it stopped.
  const last = booksOf(cfg);
  if (last.toPayOut() > 0n) {
    // Each payout, and its arrival, is said by the books themselves.
    await last.redeemDue(1n);
    const failed = last.payoutFailure();
    if (failed) throw new Error(`${payoutFailedSentence(failed)} The listing is closed and the node is stopped: ${typed()} leave once more tries only the payout`);
  }
  const [listed, purse] = await reading(conn.rpcEndpoint, 'The node has left all the same')(conn.getMultipleAccountsInfo([node.pda, pda.ata(w.publicKey, node.mint)]));
  console.log(leftLines({ earned: listed ? decodeProvider(listed.data).settled : 0n, held: purse ? purse.data.readBigUInt64LE(64) : 0n, wallet, dir: dirname(at), typed: typed() }).join('\n'));
}

/** `orrery withdraw --to <address>`: what is in this node's wallet goes to one its operator chose. */
async function withdraw() {
  const to = whereTo(flag('to')), kind = (flag('token') ?? 'usdc').toLowerCase().replace(/^\$/, '');
  if (kind !== 'usdc' && kind !== 'orey') throw new Error('--token takes usdc or orey');
  // The node set up on this computer names the wallet, and its own key can pay for the transfer.
  const at = flag('config', home('provider.json'))!, there = existsSync(expand(at));
  if (has('config') && !there) throw new Error(`there is no node config at ${at}`);
  const cfg = there ? readProviderConfig(expand(at), at, CLI) : null;
  const walletPath = expand(flag('wallet') ?? (process.env.ORRERY_WALLET || cfg?.wallet || home('wallet.json')));
  if (!existsSync(walletPath)) throw new Error(`there is no wallet at ${walletPath}. --wallet <file> names the one to send from`);
  const w = loadKeypair(walletPath), wallet = w.publicKey.toBase58();
  if (cfg) cfg.rpcUrl = flag('rpc', process.env.ORRERY_RPC_URL ?? cfg.rpcUrl) ?? cfg.rpcUrl;
  const own = cfg ? booksOf(cfg) : null, node = own?.authority.equals(w.publicKey) ? own : null;
  const conn = node?.conn ?? rpcConnection(cfg?.rpcUrl ?? rpc());
  const asked = reading(conn.rpcEndpoint, 'Nothing was sent');
  let token = { mint: node?.mint ?? mint(), program: TOKEN_PROGRAM, symbol: 'USDC', decimals: 6 };
  if (kind === 'orey') {
    const on = await asked(conn.getAccountInfo(pda.config())), set = on ? decodeConfig(on.data).bondMint : PublicKey.default;
    const info = set.equals(PublicKey.default) ? null : await asked(conn.getAccountInfo(set));
    if (!info) throw new Error('the network token is not set on this program yet');
    // A mint keeps its decimals in its 45th byte, whichever of the two token programs made it.
    token = { mint: set, program: info.owner, symbol: '$OREY', decimals: info.data[44] };
  }
  const accounts = [tokenAccount(w.publicKey, token), to, tokenAccount(to, token), w.publicKey, ...(node ? [node.node.publicKey] : [])];
  const [purse, dest, into, inWallet, onKey] = await asked(conn.getMultipleAccountsInfo(accounts));
  const bad = badDestination(to, { wallet: w.publicKey, nodeKey: node?.node.publicKey, on: dest });
  if (bad) throw new Error(bad);
  const held = purse ? purse.data.readBigUInt64LE(64) : 0n, waiting = kind === 'usdc' && node ? node.toPayOut() : 0n;
  const more = waiting > 0n ? [`$${usd(waiting)} more is signed to this node and not in its wallet yet. ${CLI} provider redeem --config ${at} pays it out now`] : [];
  if (held === 0n) {
    process.exitCode = 1;
    return console.log([`there is no ${token.symbol} in the node\u2019s wallet ${wallet}`, ...more].join('\n'));
  }
  const units = howMuch(flag('amount'), held, token), text = amountText(units, token);
  const [keep, opens] = await asked(Promise.all([conn.getMinimumBalanceForRentExemption(0), into ? 0 : conn.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_BYTES)]));
  const have = inWallet?.lamports ?? 0, pays = whoPays({ wallet: have, key: node ? onKey?.lamports ?? 0 : null, opens, keep });
  if (!pays.by) throw new Error(nobodyPays({ wallet, have, cost: pays.cost, opens, keep, symbol: token.symbol }));
  console.log(`from  ${wallet}  the node\u2019s wallet, with ${amountText(held, token)} in it\nto    ${to.toBase58()}`);
  if (!(await sure(`send ${text}? It cannot be taken back`, 'nothing was sent: add --yes to send without being asked'))) return console.log('nothing was sent');
  const payer = pays.by === 'key' ? node!.node : w;
  const tx = await sendFresh(conn, () => withdrawal({ wallet: w.publicKey, payer: payer.publicKey, to, token, units }), pays.by === 'key' ? [payer, w] : [w]);
  console.log([`sent  ${text}  tx ${tx}`, ...(pays.by === 'key' ? [`the node\u2019s own key paid the ${(pays.cost / 1e9).toFixed(6)} SOL it cost: the wallet has too little of it`] : []), ...more].join('\n'));
}

/** Set by `orrery join`, which takes the steps of `provider init`, `register` and `start` itself: they leave out what
 * they would tell an operator to type next. */
let joining = false;
/** `orrery join` in front of a person: short rows (provider/window.ts). A log, and --verbose, get the whole sentences. */
const inWindow = () => joining && !!process.stdout.isTTY && !has('verbose');
const columns = () => process.stdout.columns || 80;
const sayRow = (label: string, text: string) => console.log(row(label, text, columns(), inkOf(process.env)));
/** A sentence in a window breaks between words. Not for one that has a command in it: a copy of that would be cut in two. */
const folded = (text: string) => (inWindow() ? text.split('\n').flatMap((l) => (l.startsWith(' ') ? [l] : wrap(l, Math.min(columns(), 100) - 1))).join('\n') : text);
/** Says a sentence, or in a window the row that stands for it; null is nothing there. */
const sayOr = (line: string, short: Short) => (!inWindow() ? console.log(line) : short && sayRow(...short));
/** Whether `orrery join` chose the node this one is reached through, and may choose again. */
let carrierFound = false;
const setFlag = (name: string, value: string) => { if (!has(name)) argv.push(`--${name}`, value); };

const nodeLog = () => home('node.log');
const typed = () => typedAs(process.argv[1] ?? '', process.env.ORRERY_AS);
/** `orrery ask`. The answer alone goes to standard output, so it can be piped on; who answered and what it cost go beside
 * it, to standard error. */
const sameIn = (c: Compared): string => `${c.same} ${c.same === 1 ? 'clause says' : 'clauses say'} the same words in both${c.renumbered ? `, ${c.renumbered} of them under another number` : ''}`;
/** The contract in the pipe held against the version that came before it. */
async function against(file: string | undefined, now: string) {
  if (!file || !now) throw new Error(`--was names the version before, and the newer one goes in a pipe: ${CLI} ask --was offer.pdf "Which change is worst for me?" < offer-back.pdf`);
  let had: Buffer;
  try { had = readFileSync(file); } catch { throw new Error(`${file} could not be opened`); }
  const was = await wordsIn(had).catch((e: Error) => { throw new Error(`${basename(file)} ${e.message}`); }), both = versionsIn(was.trim(), now);
  if (!both) throw new Error(`${basename(file)} and the file in the pipe do not look like two versions of one contract`);
  return both;
}
/** What was found in a statement, for a program: amounts in units and not in cents. */
function forJson(s: Statement) {
  const one = (c: Comes) => ({ who: c.who, amount: c.cents / 100, every: c.every, ...(c.varies ? { varies: true } : {}), ...(c.was ? { was: c.was / 100, since: isoDay(c.since!) } : {}), aYear: c.year / 100, last: isoDay(c.last) });
  return { lines: s.rows, from: isoDay(s.from), to: isoDay(s.to), currency: s.sign, aYear: inAYear(s) / 100, comesBack: s.comes.map(one), rentLoansTransfers: s.fixed.map(one), stopped: s.ended.map(one), fees: s.fees.map((f) => ({ who: f.who, amount: f.cents / 100, times: f.times })) };
}
const isoDay = (on: number): string => new Date(on * 86_400_000).toISOString().slice(0, 10);
const ALONE = (a: string, i: number, all: string[]): boolean => {
  const valued = new Set(['--paid-by', '--invite', '--holder', '--pay', '--most', '--model', '--router', '--proxy', '--rpc', '--mint', '--was', '--statements', '--each', '--folder', '--columns', '--out', '--budget', '--talk', '--effort']);
  return !a.startsWith('--') && !valued.has(all[i - 1] ?? '');
};
/** How long the model is to think, when it was said. */
const effortAsked = () => (has('effort') ? effortIn(flag('effort')) : undefined);
const askedIn = (): string => argv.slice(1).filter((a, i, all) => ALONE(a, i, all) && !isAddress(a)).join(' ').trim();
/** The page a question is about, when an address stands beside it. */
const askedAbout = (): string | null => {
  const all = argv.slice(1).filter((a, i, all) => ALONE(a, i, all) && isAddress(a));
  if (all.length > 1) throw new Error('one page goes with a question. Ask about each of them on its own');
  return all[0] ?? null;
};
/** The papers in the folder named with --folder, with how far it is on a terminal: a few hundred PDFs take a minute. */
async function foldersPapers(piped: boolean): Promise<Papers> {
  const at = flag('folder') ?? '', beside = ['was', 'statements'].find(has);
  if (beside) throw new Error(`--${beside} does not go with --folder`);
  if (piped) throw new Error('--folder reads the files in a folder, so nothing goes in the pipe beside it');
  if (!at || at.startsWith('--')) throw new Error(`--folder takes the folder with the papers in it: ${CLI} ask --folder ~/Documents/contracts "Which of these renew on their own?"`);
  return readFolder(at);
}
/** Every paper in a folder. */
async function readFolder(at: string): Promise<Papers> {
  const tty = !!process.stderr.isTTY && !has('json');
  let shown = 0;
  try {
    return await papersIn(expand(at), (read, of) => {
      if (!tty || Date.now() - shown < 120) return;
      shown = Date.now();
      process.stderr.write(`\r\x1b[2K  reading ${read.toLocaleString('en-US')} of ${of.toLocaleString('en-US')} files on this computer`);
    });
  } finally {
    if (shown) process.stderr.write('\r\x1b[2K');
  }
}
/** A model that answered, twice, and not what it was asked. */
class Beside extends Error {}
/** `orrery ask --each`: one question about every file in a folder, each file on its own, and the answers in a table. */
async function askEach() {
  const beside = ['look', 'was', 'statements', 'folder', 'private', 'talk'].find(has);
  if (beside) throw new Error(`--${beside} does not go with --each`);
  const folder = expand(flag('each') ?? ''), out = has('out') ? expand(flag('out') ?? '') : null, columns = has('columns') ? columnsIn(flag('columns')) : null, effort = effortAsked(), question = askedIn(), json = has('json');
  if (!folder || folder.startsWith('--')) throw new Error(`--each takes the folder with the files in it: ${CLI} ask --each ~/invoices --columns "vendor, date, total" --out invoices.csv`);
  if (out !== null && (!out || out.startsWith('--'))) throw new Error('--out takes the name of the table to write, like --out invoices.csv');
  const files = filesIn(folder, out ?? undefined);
  if (!question && !columns) throw new Error(`what do you want to know about each file? ${CLI} ask --each ${flag('each')} "What does this one ask me to do?" or --columns "vendor, date, total"`);
  const site = has('paid-by') ? deskAt(flag('paid-by')) : null;
  if (!site) for (const [f, what] of [['invite', 'a site that answers only some people'], ['holder', 'a site that answers the holders of a token'], ['pay', 'a site that charges for its answers']]) if (has(f)) throw new Error(`--${f} goes with --paid-by and ${what}`);
  const budget = flag('budget');
  if (has('budget') && (site || !(Number(budget) > 0))) throw new Error(site ? '--budget holds your own router to a sum. With --paid-by the site pays, and says when it has paid enough' : '--budget takes the most all of it may cost, in dollars: --budget 0.05');
  if (site && has('scatter')) throw new Error('--scatter needs your own router, which knows whose computer each node is. With --paid-by the site says who can answer');
  const head = columns ? ['file', ...columns, 'check'] : ['file', 'answer'], sheet = new Sheet(out, head), todo = files.filter((f) => !sheet.has(f)), had = files.length - todo.length;
  const wide = process.stderr.columns || 80, ink = process.stderr.isTTY ? inkOf(process.env) : PLAIN, said = (label: string, t: string) => { if (!json) process.stderr.write(`${row(label, t, wide, ink)}\n`); };
  const mine = site ? inviteTo(site) : null, at = (flag('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`).replace(/\/$/, '');
  const models = site ? null : await routerModels(at);
  if (!site && !models) throw new Error(`no router answers at ${at}. Start yours with ${startRouter(!!walletFlag())}, or let a site pay for a few files: ${CLI} ask --paid-by orrerynode.com --each ${flag('each')}`);
  const wanted = flag('model') ?? (models ? pickModel(models) : null), model = has('scatter') && wanted ? modelsOf(wanted) : wanted;
  if (!site && !model) throw new Error(`the router lists no model yet; see ${CLI} models`);
  const conn = rpcConnection(rpc()), listedKey = listedOn(conn), purse = purseOf(conn), book = site ? bookTo(site) : null, holding = site && !book ? await holdingTo(site) : null;
  const scatter = has('scatter') && todo.length ? await scattering(at, files.length, `${flag('each')} has one file in it, which`) : null, task = jobOf('each', budget), asks = asksFor(question, columns);
  const read = new Map<string, number>(), look: { file: string; wrong: string[]; twoWays: TwoWays[]; check: string }[] = [], wordless: string[] = [], orders = new Set<Order>();
  const longest = Math.max(...files.map((f) => f.length));
  let units = 0, done = 0, keptHere = 0, who: Who | undefined;
  said('files', `${files.length}${had ? `, and ${out} has ${had === files.length ? 'all of them' : `${had} of them`} already` : ''}. Each is sealed and asked about on its own`);
  if (!json) process.stderr.write('\n');
  const toOne = async (file: string, about: string, asked: string, note?: string): Promise<{ answer: string; by: string; model: string; cost: string | null }> => {
    if (!site) {
      const { text, receipt } = await askRouter(at, model!, [...(note ? [{ role: 'system', content: note }] : []), { role: 'user', content: `${asked}\n\nThe file:\n${about}` }], () => undefined, { ...task, ...scatter?.on(files.indexOf(file)) }, effort ? { reasoning_effort: effort } : {});
      return { answer: plain(text), by: receipt?.node ?? 'the node that answered', model: receipt?.model ?? model!, cost: receipt?.cost ?? null };
    }
    const r = await askSite({ site, ...mine!.with, ...(book ? { pass: book } : holding ? { pass: holding.pass } : {}), question: asked, attached: `The file:\n${about}`, ...(note ? { note } : {}), ...(effort ? { effort } : {}), model, listedKey, get: fetchPeer, ...(purse ? { pay: purse.forOne() } : {}) });
    mine!.took();
    return { answer: r.answer, by: r.node.name, model: r.model, cost: r.charged?.usd ?? r.cost };
  };
  // The words of a file are read once. With --keep-names all of them are read first: the lease says who the gym only names.
  const words = new Map<string, Promise<string>>(), wordsOf = (file: string): Promise<string> => words.get(file) ?? words.set(file, (async () => (await wordsIn(readFileSync(pathIn(folder, file)))).trim())()).get(file)!;
  if (has('keep-names') && todo.length) {
    const all: string[] = [];
    for (const f of files) all.push(await wordsOf(f).catch(() => ''));
    who = whoIn(all);
  }
  const one = async (file: string) => {
    let text: string;
    try {
      text = await wordsOf(file);
      if (!text) throw new Error('has no words in it');
    } catch (e) { return void wordless.push(`${file} ${(e as Error).message}`); }
    const kept = has('keep-names') ? keeper() : null;
    if (who) kept?.among(who);
    const about = kept ? kept.out(text) : text, asked = kept ? kept.out(asks) : asks;
    let cells: string[] | null = null, got: Awaited<ReturnType<typeof toOne>> | null = null;
    // A model now and then answers beside the point. It is asked once more, and paid once more.
    for (let tries = 0; !cells && tries < 2; tries++) {
      got = await toOne(file, about, asked, kept?.note());
      units += Math.round(Number(got.cost ?? 0) * 1e6);
      read.set(got.by, (read.get(got.by) ?? 0) + 1);
      const whole = kept ? kept.whole(got.answer) : got.answer;
      cells = columns ? cellsIn(whole, columns) : whole.trim() ? [whole.trim()] : null;
    }
    if (!cells) throw new Beside(columns ? `${got!.model} did not answer with the columns. Name another model with --model` : 'the answer was empty');
    const { wrong, twoWays } = columns ? lookedUp(cells, columns, text) : { wrong: [], twoWays: [] }, own = columns ? orderIn(text) : null;
    if (own) orders.add(own);
    const check = [...wrong, ...twoWays.flatMap((t) => saidOf(t, null) ?? [])];
    sheet.add([file, ...cells, ...(columns ? [check.join('; ')] : [])]);
    keptHere += kept?.list().length ?? 0;
    done++;
    if (check.length) look.push({ file, wrong, twoWays, check: '' });
    if (json) return console.log(JSON.stringify({ file, ...(columns ? { row: Object.fromEntries(columns.map((c, i) => [c, cells![i] || null])), check } : { answer: cells[0] }), model: got!.model, node: got!.by, cost: got!.cost }));
    process.stderr.write(`${eachLine(`${done + had} of ${files.length}`, file, columns ? cells : [cells[0].replace(/\s+/g, ' ')], wide, ink, longest)}\n`);
  };
  const about = (e: Error): Whose => ((e instanceof SiteSaid && e.status < 500) || (e instanceof Refused && [402, 409, 429].includes(e.status)) ? 'every file' : e instanceof Refused && e.status === 400 ? 'this file' : e instanceof Beside ? 'not again' : 'who knows');
  const stopped = todo.length ? await throughAll(todo, site ? 2 : 4, one, {
    about,
    missed: (file, why) => { if (!json) process.stderr.write(`${eachLine('', file, [why], wide, ink, longest)}\n`); },
    again: (n, waits) => said('again', `${n === 1 ? 'one file' : `${n} files`} got no answer and ${n === 1 ? 'is' : 'are'} asked about once more${waits ? `, in ${waits / 1000} seconds` : ''}`),
  }) : null, missed = todo.filter((f) => !sheet.has(f) && !wordless.some((w) => w.startsWith(`${f} `)));
  // Only now is it known which way round the files of this folder write their dates.
  const order = orders.size === 1 ? [...orders][0] : null;
  for (const l of look) {
    l.check = [...l.wrong, ...l.twoWays.flatMap((t) => saidOf(t, order) ?? [])].join('; ');
    sheet.mark(l.file, l.check);
  }
  sheet.save(files);
  if (!json && !out && !process.stdout.isTTY) process.stdout.write(sheet.text(files));
  if (!json) process.stderr.write('\n');
  const most = Math.max(0, ...read.values()), asked = [...read.values()].reduce((n, x) => n + x, 0);
  if (done) said('paid', `$${(units / 1e6).toFixed(6)} ${site ? `by ${site.host}` : 'from your wallet'}, ${read.size === 1 ? `to ${[...read.keys()][0]}` : `to ${read.size} computers. None of them read more than ${most} of the ${asked}`}`);
  const went = await scatter?.went();
  if (went) said('scattered', went.said);
  if (done && has('keep-names')) said('kept here', keptHere ? `${keptHere} names and numbers. The nodes read stand-ins` : 'nothing: no names or numbers were found');
  const open = look.filter((l) => l.check);
  if (open.length) said('look at', `${open.slice(0, 6).map((l) => `${l.file}, ${l.check}`).join('. ')}${open.length > 6 ? `. And ${open.length - 6} more in the last column` : ''}`);
  if (wordless.length) said('left out', `${wordless.slice(0, 4).join(', ')}${wordless.length > 4 ? `, and ${wordless.length - 4} more` : ''}`);
  if (done || had) said('table', out ? `${out}, ${sheet.size} row${sheet.size === 1 ? '' : 's'}` : process.stdout.isTTY ? 'add --out table.csv to keep it' : `${sheet.size} rows`);
  if (stopped || missed.length) throw new Error(`${stopped ? `stopped after ${done + had} of ${files.length}: ${stopped.replace(/\.$/, '')}` : `no answer about ${missed.length} of ${files.length}: ${missed.slice(0, 4).join(', ')}${missed.length > 4 ? ` and ${missed.length - 4} more` : ''}`}${out ? '. The same command goes on where this ended' : ''}`);
}
/** `orrery draw "<words>"`: one picture, sealed on its way there and on its way back, in a file nothing else has the name of. */
async function drawPicture() {
  const valued = new Set(['--shape', '--out', '--model', '--router', '--paid-by', '--invite', '--key', '--rpc', '--proxy']), typed = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1] ?? ''));
  const how = `${CLI} draw "a paper boat on a flooded street at dawn"`, json = has('json'), priv = has('private'), site = has('paid-by') ? deskAt(flag('paid-by')) : null;
  let from: ReturnType<typeof fstatSync> | null = null;
  try { from = typed.length ? null : fstatSync(0); } catch { /* it was closed */ }
  if (!typed.length && !from?.isFIFO() && !from?.isFile()) throw new Error(`say what it should show: ${how}`);
  const words = wordsToDraw(typed.length ? typed.join(' ') : (await buffer(process.stdin)).toString('utf8'));
  for (const f of ['shape', 'out', 'model', 'router']) if (has(f) && (!flag(f) || flag(f)!.startsWith('--'))) throw new Error(`--${f} needs something after it: ${how} --${f} ${{ shape: 'tall', out: 'boat.jpg', model: 'krea-2-turbo', router: `http://127.0.0.1:${ROUTER_PORT}` }[f]}`);
  if (site && priv) throw new Error('--private needs your own router, which checks the enclave itself. With --paid-by the words are sealed to the node that draws');
  if (site && has('model')) throw new Error('with --paid-by the site picks the model that draws');
  if (!site && has('invite')) throw new Error(NO_SITE);
  // Where it goes is settled before anything is paid for.
  const ratio = ratioOf(flag('shape')), to = has('out') ? resolvePath(expand(flag('out')!)) : process.cwd(), folder = existsSync(to) && statSync(to).isDirectory(), ext = folder ? 'jpg' as const : extOf(to);
  if (!folder && existsSync(to)) throw new Error(`${flag('out')} is there already. Name another file, or move that one`);
  if (!ext) throw new Error('--out names a file that ends in .jpg, .png or .webp, or a folder that is there');
  if (!folder && !existsSync(dirname(to))) throw new Error(`the folder for ${flag('out')} is not there`);
  const wide = process.stderr.columns || 80, ink = process.stderr.isTTY ? inkOf(process.env) : PLAIN, said = (label: string, t: string) => { if (!json) process.stderr.write(`${row(label, t, wide, ink)}\n`); };
  let picture: Picture, by: { name: string; model: string; cost: string | null; paidBy: string | null; ofKey?: number; left?: number | null };
  if (site) {
    const mine = inviteTo(site), book = bookTo(site), d = await drawSite({ site, ...mine.with, ...(book ? { pass: book } : {}), listedKey: listedOn(rpcConnection(rpc())), get: fetchPeer, words, ratio, ext, on: (e) => said('drawing', `${e.name} with ${e.model}. Sealed to its key${e.onChain ? ', the one in its listing on Solana' : '. Solana could not be read to look the key up'}${e.answers ? `. It takes ${answersOf(e.answers)} of your key, once the picture is here` : ''}`) });
    mine.took();
    picture = d.picture;
    by = { name: d.node.name, model: d.model, cost: d.cost, paidBy: site.host, ...(book ? { ofKey: d.ofKey, left: book.left() } : {}) };
  } else {
    const at = (flag('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`).replace(/\/$/, ''), models = (await routerModels(at)) as { id?: string; kind?: string; private_providers?: number; pricing?: { completion_per_million?: number } }[] | null;
    if (!models) throw new Error(`no router answers at ${at}. Start yours with ${startRouter(!!walletFlag())}, or let a site pay: ${CLI} draw --paid-by orrerynode.com "${words.slice(0, 60)}"`);
    const draw = models.filter((m) => m.kind === 'image' && m.id && (!priv || (m.private_providers ?? 0) > 0)).sort((a, b) => (a.pricing?.completion_per_million ?? 0) - (b.pricing?.completion_per_million ?? 0)), named = flag('model') ?? draw[0]?.id;
    if (!named) throw new Error(priv ? 'no node draws inside an enclave your router verified right now' : 'no node on the network draws right now. Try again in a minute');
    const model = priv && !/:/.test(named) ? `${named}:private` : named;
    said('drawing', `with ${model}, through your router`);
    const r = await pictureFromRouter(at, drawingOf(model, words, ratio, ext)).catch((e: Error) => { throw new Error(plain(e.message).slice(0, 300)); }), got = pictureIn(r.answer);
    if (!got) throw new Error('no picture came back');
    let name = r.node ?? 'the node that drew it';
    try { name = decodeURIComponent(name); } catch { /* as it came */ }
    picture = got;
    by = { name: plain(name).slice(0, 40), model, cost: r.cost, paidBy: null };
  }
  // What came is named for what it is, whatever was asked for.
  const dir = folder ? to : dirname(to), as = join(dir, keepIn(dir, folder ? nameFor(words, picture.ext) : extOf(to) === picture.ext ? basename(to) : `${basename(to, extname(to))}.${picture.ext}`, picture.bytes)), here = relative(process.cwd(), as), shown = here && !here.startsWith('..') ? here : as;
  if (json) return console.log(JSON.stringify({ file: as, model: by.model, node: by.name, cost: by.cost, paidBy: by.paidBy, ...(by.ofKey ? { ofKey: by.ofKey, left: by.left ?? null } : {}), bytes: picture.bytes.length }));
  said('drawn', `${shown}, ${Math.ceil(picture.bytes.length / 1024).toLocaleString('en-US')} KB`);
  said('paid', by.ofKey ? `${answersOf(by.ofKey)} of your key, with ${(by.left ?? 0).toLocaleString('en-US')} left. ${by.paidBy} paid ${by.name}${by.cost ? ` $${by.cost}` : ''}` : by.paidBy ? `${by.cost ? `$${by.cost} ` : ''}by ${by.paidBy} to ${by.name}` : `$${by.cost ?? '?'} from your wallet to ${by.name}`);
  if (by.paidBy) said('sealed', `both ways. ${by.paidBy} carried two boxes it can't open`);
  if (!process.stdout.isTTY) console.log(as);
}
/** `orrery translate <file> --into <language>`: a whole paper, with the names left here and every number looked up again. */
async function translatePaper() {
  const valued = new Set(['--into', '--out', '--model', '--router', '--budget', '--effort', '--paid-by', '--invite', '--holder', '--pay', '--most', '--rpc', '--mint', '--proxy']), files = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1] ?? ''));
  const how = `${CLI} translate letter.pdf --into English`, [file, more] = files, json = has('json'), out = has('out') ? flag('out') ?? '' : null;
  if (more) throw new Error(`one paper at a time: ${how}`);
  // Only a pipe or a file is waited for, as with `orrery ask`.
  let from: ReturnType<typeof fstatSync> | null = null;
  try { from = file ? null : fstatSync(0); } catch { /* it was closed */ }
  if (!file && !from?.isFIFO() && !from?.isFile()) throw new Error(`name the paper to translate: ${how}`);
  if (has('into') && (!flag('into') || flag('into')!.startsWith('--'))) throw new Error(`--into names the language: ${how}`);
  if (out !== null && (!out || out.startsWith('--'))) throw new Error('--out names the file to write: --out letter.html has both beside each other, any other name the translation as text');
  if (out && existsSync(expand(out))) throw new Error(`${out} is there already. Name another file, or move that one`);
  const into = languageIn(flag('into'), Intl.DateTimeFormat().resolvedOptions().locale), effort = effortAsked() ?? 'low', priv = has('private'), budget = flag('budget'), site = has('paid-by') ? deskAt(flag('paid-by')) : null;
  if (site && priv) throw new Error('--private needs your own router, which checks the enclave itself. With --paid-by each part is sealed to the node that answers');
  if (site && has('scatter')) throw new Error('--scatter needs your own router, which knows whose computer each node is. With --paid-by the site says who can answer');
  if (has('budget') && (site || !(Number(budget) > 0))) throw new Error(site ? '--budget holds your own router to a sum. With --paid-by the site pays, and says when it has paid enough' : '--budget takes the most all of it may cost, in dollars: --budget 0.05');
  if (!site) for (const [f, what] of [['invite', 'a site that answers only some people'], ['holder', 'a site that answers the holders of a token'], ['pay', 'a site that charges for its answers']]) if (has(f)) throw new Error(`--${f} goes with --paid-by and ${what}`);
  let had: Buffer;
  try { had = file ? readFileSync(expand(file)) : await buffer(process.stdin); } catch { throw new Error(`${file} could not be opened`); }
  const name = file ? basename(file) : 'the paper', text = (await wordsIn(had).catch((e: Error) => { throw new Error(`${name} ${e.message}. Save its words as text first`); })).trim();
  if (!text) throw new Error(`${name} has no words in it to read. A scan is a picture`);
  const names = keeper(), n = (k: number, one: string) => `${k.toLocaleString('en-US')} ${one}${k === 1 ? '' : 's'}`;
  // All of it is read for names first: somebody who signs on the last page is named on the first.
  names.out(asRead(text));
  const paper = paperOf(name, text, names.list(), has('scatter') ? 4 : 1), others = inOtherLetters(text) ? ' Names are looked for in Latin letters only, and this paper is written in others.' : '';
  if (has('look')) {
    console.log(paper.parts.map((which) => partFor(paper, which, into, names).text).join('\n\n'));
    process.stderr.write(`\n${names.list().map((h) => `${h.as}  ${h.show}`).join('\n') || 'no names or numbers were found'}\n\nThese are the words as they would go, ${paper.parts.length === 1 ? 'in one part' : `in ${paper.parts.length} parts`}. Nothing was sent.${others} It can miss a name: look before you send.\n`);
    return;
  }
  const wide = process.stderr.columns || 80, ink = process.stderr.isTTY ? inkOf(process.env) : PLAIN, said = (label: string, t: string) => { if (!json) process.stderr.write(`${row(label, t, wide, ink)}\n`); };
  const mine = site ? inviteTo(site) : null, at = (flag('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`).replace(/\/$/, ''), models = site ? null : await routerModels(at);
  if (!site && !models) throw new Error(`no router answers at ${at}. Start yours with ${startRouter(!!walletFlag())}, or let a site pay for a short one: ${how} --paid-by orrerynode.com`);
  const named = flag('model') ?? (models ? pickModel(models, { private: priv }) : null), refused = priv && models ? privateRefusal(models, has('scatter') ? named?.split(/[,|]/)[0] : named ?? undefined) : null;
  if (refused) throw new Error(refused);
  if (!site && !named) throw new Error(`the router lists no model yet; see ${CLI} models`);
  const model = has('scatter') && named ? modelsOf(named, priv) : priv && !/:/.test(named!) ? `${named}:private` : named, conn = rpcConnection(rpc()), listedKey = listedOn(conn), purse = purseOf(conn), holding = site ? await holdingTo(site) : null, scatter = has('scatter') ? await scattering(at, paper.parts.length, name) : null, task = jobOf('translate', budget, priv);
  const whole = new Map<number, string>(), bare = new Set<number>(), read = new Map<string, number>(), at0 = Date.now();
  let units = 0, asked = 0, first = site && !named ? WRITES_WELL : undefined, tells: Record<string, unknown> = { reasoning_effort: effort };
  said('paper', `${name}, ${n(paper.paragraphs.length, 'paragraph')} into ${into.name}`);
  said('kept here', names.said() ? `${names.said()}. The nodes read stand-ins such as ${standsFor(names.list())}` : 'nothing: no names or numbers were found');
  if (others) said('', others.trim());
  const toOne = async (p: Part, part: number): Promise<{ answer: string; cut: boolean }> => {
    const bySite = (m: string | null | undefined) => askSite({ site: site!, ...mine!.with, ...(holding ? { pass: holding.pass } : {}), question: `${p.system}\n\n${p.asks}`, attached: p.text, model: m, effort, listedKey, get: fetchPeer, ...(purse ? { pay: purse.forOne() } : {}) }).then((a) => { mine!.took(); return { answer: a.answer, cut: a.cut, by: a.node.name, cost: a.charged?.usd ?? a.cost }; });
    const byRouter = () => askRouter(at, model!, [{ role: 'system', content: p.system }, { role: 'user', content: `${p.asks}\n\n${p.text}` }], () => undefined, { ...task, ...scatter?.on(part) }, tells).then((a) => ({ answer: plain(a.text), cut: a.finish === 'length' || !a.whole, by: a.receipt?.node ?? 'the node that answered', cost: a.receipt?.cost ?? null }));
    const r = site
      // The larger model first. When no computer that has it is up, whichever the site picks.
      ? await bySite(first ?? model).catch((e: Error) => { if (!first || e instanceof SiteSaid) throw e; first = undefined; return bySite(model); })
      // An enclave behind a node turns the word away itself, and nobody on the way there can take it out for it.
      : await byRouter().catch((e: Error) => { if (!tells.reasoning_effort || !(e instanceof Refused) || !refusesEffort(e.status, e.message)) throw e; tells = {}; return byRouter(); });
    units += Math.round(Number(r.cost ?? 0) * 1e6);
    asked++;
    read.set(r.by, (read.get(r.by) ?? 0) + 1);
    return r;
  };
  let done = 0;
  const stopped = await throughAll(paper.parts.map((_, k) => String(k)), site ? 1 : 4, async (key) => {
    const left = await fill(paper, paper.parts[Number(key)]!, into, names, whole, (p) => toOne(p, Number(key)), bare);
    if (left.length) throw new Beside(`${left.length === 1 ? `paragraph ${left[0]! + 1}` : `${left.length} paragraphs from ${left[0]! + 1} on`} did not come back`);
    done++;
    if (paper.parts.length > 1) said(`${done} of ${paper.parts.length}`, `paragraphs ${paper.parts[Number(key)]![0]! + 1} to ${paper.parts[Number(key)]!.at(-1)! + 1}`);
  }, {
    about: (e: Error): Whose => ((e instanceof SiteSaid && e.status < 500) || (e instanceof Refused && [402, 409, 429].includes(e.status)) ? 'every file' : e instanceof Refused && e.status === 400 ? 'this file' : e instanceof Beside ? 'not again' : 'who knows'),
    missed: (key, why) => said('missed', `part ${Number(key) + 1}: ${why.replace(/\.$/, '')}`),
    again: (k, waits) => said('again', `${n(k, 'part')} got no answer and ${k === 1 ? 'is' : 'are'} asked about once more${waits ? `, in ${waits / 1000} seconds` : ''}`),
  });
  const went = await scatter?.went();
  if (!whole.size) throw new Error(stopped ? stopped.replace(/\.$/, '') : `nothing of ${name} came back translated. Ask again, or name another model with --model`);
  const look = toLookAt(paper, whole, into, names.list(), bare), gone = paper.paragraphs.length - whole.size;
  if (out) writeFileSync(expand(out), /\.html?$/i.test(out) ? besideEachOther(paper, whole, into, look) : textOf(paper, whole));
  if (json) console.log(JSON.stringify({ paper: name, into: into.name, model, paragraphs: paper.paragraphs.map((p, i) => ({ from: p, to: whole.get(i) ?? null, look: look.find((l) => l.at === i)?.says ?? [] })), keptHere: names.list().length, cost: (units / 1e6).toFixed(6), ...(went ? { scattered: went.went } : {}) }));
  else if (!out) process.stdout.write(`${process.stdout.isTTY ? '\n' : ''}${textOf(paper, whole)}${process.stdout.isTTY ? '\n' : ''}`);
  const real = look.filter((l) => whole.has(l.at));
  said('looked up', real.length ? `every number, date and name. Look at ${real.length === 1 ? 'this one' : 'these'} again:` : `every number, date and name${gone ? ' of what came back' : ''}: all there. Whether a sentence says the same is more than this can tell`);
  if (!json) for (const l of real.slice(0, 8)) process.stderr.write(`${row('', `paragraph ${l.at + 1}: ${l.says.join('. ')}`, wide, ink)}\n`);
  if (real.length > 8) said('', `and ${real.length - 8} more${out ? '' : '. --out letter.html has all of them beside the original'}`);
  said('paid', `$${(units / 1e6).toFixed(6)} ${site ? `by ${site.host}` : 'from your wallet'}, for ${n(asked, 'answer')} from ${read.size === 1 ? [...read.keys()][0] : `${read.size} computers`} in ${Math.max(1, Math.round((Date.now() - at0) / 1000))} s`);
  if (went) said('scattered', went.said);
  if (out) said('written', `${out}${/\.html?$/i.test(out) ? ', both beside each other' : ''}`);
  if (gone) throw new Error(`${n(gone, 'paragraph')} of ${paper.paragraphs.length} ${gone === 1 ? 'is' : 'are'} not translated${out && /\.html?$/i.test(out) ? `, and ${gone === 1 ? 'has' : 'have'} nothing beside ${gone === 1 ? 'it' : 'them'}` : ` and ${gone === 1 ? 'stands' : 'stand'} there the way ${gone === 1 ? 'it was' : 'they were'}`}${stopped ? `: ${stopped.replace(/\.$/, '')}` : ''}`);
}
/** `orrery batch <requests.jsonl>`: every request in a file, and the answers in another. */
async function askBatch() {
  const valued = new Set(['--out', '--model', '--budget', '--at-once', '--router']), files = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1] ?? '')), how = `${CLI} batch requests.jsonl`;
  if (files.length !== 1) throw new Error(files.length ? `one file of requests at a time: ${how}` : `name the file with the requests in it: ${how}`);
  for (const f of ['out', 'model', 'budget', 'at-once', 'router']) if (has(f) && (!flag(f) || flag(f)!.startsWith('--'))) throw new Error(`--${f} needs something after it: ${how} --${f} ${{ out: 'answers.jsonl', model: 'llama-3.3-70b', budget: '0.50', 'at-once': '8', router: 'http://127.0.0.1:7171' }[f]}`);
  const file = expand(files[0]), out = has('out') ? expand(flag('out')!) : `${file.replace(/\.(jsonl|ndjson|json|txt)$/i, '')}.results.jsonl`, budget = flag('budget'), atOnce = Number(flag('at-once', '4'));
  if (budget !== undefined && !(Number(budget) > 0)) throw new Error('--budget takes the most this run may cost, in dollars: --budget 0.50');
  if (!Number.isInteger(atOnce) || atOnce < 1 || atOnce > MOST_AT_ONCE) throw new Error(`--at-once takes a number from 1 to ${MOST_AT_ONCE}`);
  const at = (flag('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`).replace(/\/$/, ''), models = await routerModels(at);
  if (!models) throw new Error(`no router answers at ${at}. Start yours with ${startRouter(!!walletFlag())}`);
  const refused = has('private') ? privateRefusal(models, has('scatter') ? flag('model')?.split(/[,|]/)[0] : flag('model')) : null;
  if (refused) throw new Error(refused);
  const json = has('json'), tty = !!process.stderr.isTTY, say = json ? { row() {}, line() {} } : batchRows(tty ? inkOf(process.env) : PLAIN, process.stderr.columns || 80, tty);
  const r = await runBatch({ file, out, router: at, model: flag('model'), budget, atOnce, isPrivate: has('private'), keepNames: has('keep-names'), check: has('check'), scatter: has('scatter') }, say);
  if (json) console.log(JSON.stringify(r));
  if (r.failed || r.stopped) process.exitCode = 1;
  if (r.stopped && !json) throw new Error(`stopped after ${(r.had + r.answered).toLocaleString('en-US')} of ${r.requests.toLocaleString('en-US')}: ${r.stopped.replace(/\.$/, '')}. The same command goes on where this ended`);
}
/** `orrery check <file…>`: an answer from whatever AI, held against the files it is about. Reads two things and sends none. */
async function checkAnswer() {
  const files = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--answer'), how = `pbpaste | ${CLI} check lease.pdf, or ${CLI} check lease.pdf --answer answer.txt`;
  if (!files.length) throw new Error(`name the file the answer is about, and pipe the answer in: ${how}`);
  const words = async (file: string): Promise<string> => {
    if (isAddress(file)) return (await pageAt(file)).text;
    let had: Buffer;
    try { had = readFileSync(expand(file)); } catch { throw new Error(`${file} could not be opened`); }
    const text = (await wordsIn(had).catch((e: Error) => { throw new Error(`${basename(file)} ${e.message}. Save its words as text first`); })).trim();
    if (!text) throw new Error(`${basename(file)} has no words in it to read. A scan is a picture`);
    return text;
  };
  const read: string[] = [];
  for (const f of files) read.push(await words(f));
  const file = read.join('\n'), named = flag('answer');
  if (has('answer') && !named) throw new Error(`--answer names a file: ${CLI} check lease.pdf --answer answer.txt`);
  if (!named && process.stdin.isTTY) process.stderr.write('Paste the answer, then press Enter and ' + (process.platform === 'win32' ? 'Ctrl-Z and Enter' : 'Ctrl-D') + '.\n\n');
  const answer = named ? await words(named) : (await buffer(process.stdin)).toString('utf8').trim();
  if (!answer) throw new Error(`there is no answer to check. Copy it and pipe it in: ${how}`);
  // Amounts are worked out from the file, and from what was added up in it here where it is a bill or a statement.
  const bill = read.length === 1 ? chargesOn(file) : null, books = read.length === 1 && !bill ? statementOn(file) : null;
  const place = read.length > 1 ? 'in the files' : bill ? 'on the bill' : books ? 'on the statement' : contractLines(file).length ? 'in the contract' : 'in the file';
  const held = hold(answer, file, place, bill ? `${bill.text}\n${file}` : books?.text ?? file), off = held.filter((h) => !h.holds).length;
  if (off) process.exitCode = 1;
  if (has('json')) return console.log(JSON.stringify({ checked: held.length, secondLook: off, found: held.map((h) => ({ kind: h.kind, said: h.said, matches: h.holds, says: h.file ? `there it says \u201c${h.file.map((w) => w.say).join(' ')}\u201d` : h.says })) }));
  const tty = !!process.stdout.isTTY;
  console.log(`${tty && !named ? '\n' : ''}${heldIn(held)}${held.length ? `\n\n${heldText(held, process.stdout.columns || 80, tty ? inkOf(process.env) : PLAIN)}` : ''}`);
  const mind = off ? ' What can\u2019t be found is a reason to look, and no proof that it is wrong.' : held.some((h) => h.kind === 'quote') ? ' A quote can be right and still leave out the sentence after it that matters.' : held.length ? ' Whether it is the right one, this computer can\u2019t tell.' : '';
  process.stderr.write(`\nLooked up on this computer, with no AI in it. Nothing was sent.${mind}\n`);
}
/** `orrery dates <folder or files>`: the days ahead in somebody's papers, with those that are only implied counted. */
async function datesAhead() {
  const how = `${CLI} dates ~/Documents, or ${CLI} dates lease.pdf`, at = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--calendar'), to = flag('calendar');
  if (!at.length) throw new Error(`name a folder with your papers in it, or a file: ${how}`);
  if (has('calendar') && (!to || to.startsWith('--'))) throw new Error(`--calendar names the file to write: ${CLI} dates ~/Documents --calendar dates.ics`);
  let papers: Papers | null = null;
  const docs: { name: string; text: string }[] = [];
  for (const a of at) {
    let dir: boolean, had = Buffer.alloc(0);
    try { dir = statSync(expand(a)).isDirectory(); if (!dir) had = readFileSync(expand(a)); } catch { throw new Error(`${a} could not be opened`); }
    if (dir) { papers = await readFolder(a); docs.push(...papers.docs); continue; }
    const text = (await wordsIn(had).catch((e: Error) => { throw new Error(`${basename(a)} ${e.message}. Save its words as text first`); })).trim();
    if (!text) throw new Error(`${basename(a)} has no words in it to read. A scan is a picture`);
    docs.push({ name: basename(a), text });
  }
  const due = dueOf(docs), tty = !!process.stdout.isTTY;
  if (has('json')) return console.log(JSON.stringify({ files: docs.length, dates: due.map((d) => ({ on: isoDay(d.no), days: d.no - todayNo(), what: CALLED[d.kind], file: docs[d.doc].name, clause: d.at || null, says: d.say, counted: d.way })) }));
  const none = papers && at.length === 1 ? notIn(papers) : null, many = `${docs.length.toLocaleString('en-US')} ${docs.length === 1 ? 'file' : 'files'}`;
  console.log(due.length ? `${due.length === 1 ? 'One date' : `${due.length} dates`} coming up in ${many}\n\n${aheadText(due, docs.map((d) => d.name), process.stdout.columns || 80, tty ? inkOf(process.env) : PLAIN)}` : `No date is coming up in ${many} that this could find`);
  if (to) {
    if (existsSync(expand(to))) throw new Error(`${to} is there already. Name another file, or move that one`);
    writeFileSync(expand(to), calendarOf(due.map((d) => ({ ...d, title: titleOf(docs[d.doc].text) || docs[d.doc].name }))));
    console.log(`\n${to} has ${due.length === 1 ? 'it' : due.length === 2 ? 'both' : `all ${due.length}`}, with a reminder before each. Open it, and your calendar asks where to put them. A calendar that lives online then has them too.`);
  }
  process.stderr.write(`\nRead and counted on this computer, with no AI in it. Nothing was sent.${none ? ` ${none}.` : ''} It goes by the words papers like these are written with, so it can miss a date or take one the wrong way: read the line before you go by it.\n`);
}
const listed = (ns: Note[], wide: number) => ns.map((n, i) => wrap(`${i + 1}. ${n.t}${n.every ? '  (every time)' : ''}`, wide - 1).join('\n   ')).join('\n');
/** Notes that came over by a link. Shown first and kept on a yes: a line that somebody else wrote would go along with questions
 * from then on. */
async function takeNotes(came: Note[]): Promise<void> {
  const wide = Math.min(process.stdout.columns || 80, 100);
  // On the screen before anything else can go wrong: the link is used up.
  console.log(`${came.length === 1 ? 'A note' : `${came.length} notes`} came over by that link, which is used up:\n\n${listed(came, wide)}\n`);
  const { fresh, room } = joined(ownNotes(), came);
  if (fresh.length < came.length) console.log(`${came.length - fresh.length} of them ${came.length - fresh.length === 1 ? 'is' : 'are'} here already, and ${came.length - fresh.length === 1 ? 'stays as it is' : 'stay as they are'} here.`);
  if (fresh.length > room) console.log(`${MOST_NOTES} are kept here, so ${room ? `the first ${room} of the new ones have` : 'none of the new ones has'} room. They are all still on the device they came from.`);
  const rl = createInterface({ input: process.stdin, output: process.stdout }), yes = /^y(es)?$/i.test((await rl.question('Keep them? Only if you sent them yourself: they go along with your questions. [y/N] ')).trim());
  rl.close();
  if (!yes) return console.log('Nothing was kept.');
  // Read again: another window can have written one down while this one was waiting.
  keepNotes(joined(ownNotes(), came).all);
  console.log(listed(ownNotes(), wide));
}
/** `orrery notes`: what an AI should know about whoever uses this computer (ownnotes.ts). */
async function notesCommand() {
  const [what, ...rest] = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !['--paid-by', '--rpc'].includes(all[i - 1] ?? '')), json = has('json'), notes = ownNotes(), wide = Math.min(process.stdout.columns || 80, 100), words = rest.join(' ').trim();
  const list = (ns: Note[]) => listed(ns, wide), link = linkIn(what);
  const wrote = (after: Note[]) => { keepNotes(after); const next = ownNotes(); if (json) console.log(JSON.stringify({ file: notesFile(), notes: next })); else console.log(next.length ? list(next) : 'No notes are left.'); };
  if (link) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('a link with notes is opened at a terminal, where you see them before they are kept. The link was not used');
    if (!canKeep()) throw new Error(`nothing may be written where ${notesFile()} belongs, so the link was not used`);
    const came = await fromDevice(link, process.cwd());
    if ('notes' in came) return takeNotes(came.notes);
    return console.log(wrap(`That link had a talk, and no notes. It is kept in ${came.talk}, on this computer, and the link is used up. Go on with it: ${CLI} ask --paid-by ${new URL(link.site).host} --talk ${came.talk} "<your next question>"`, wide - 1).join('\n'));
  }
  if (what === 'add') {
    if (!words) throw new Error(`what should it know? ${CLI} notes add "I rent an apartment in Texas"`);
    const opens = walletKeysIn(words)[0];
    if (opens) throw new Error(`that looks like ${called(opens)}. It opens the wallet for whoever reads it, so it was not kept`);
    if (words.length > NOTE_CHARS) throw new Error(`a note is one line of up to ${NOTE_CHARS} characters, and this one has ${words.length}. Split it: a question takes along only the lines it needs`);
    if (notes.length >= MOST_NOTES) throw new Error(`there are ${MOST_NOTES} notes, which is all that are kept. Take one out first: ${CLI} notes remove <number>`);
    wrote(tidy([...notes, { t: words, ...(has('every') ? { every: true as const } : {}) }]));
    const tells = findPrivate(words)[0];
    if (tells && !json) console.error(`\n${wrap(`"${tells.show}" would tell the computer that answers who you are. Leave it out if you can.`, wide - 1).join('\n')}`);
    return;
  }
  if (what === 'remove') {
    const n = Number(words);
    if (!Number.isSafeInteger(n) || !notes[n - 1]) throw new Error(`which one? ${CLI} notes remove <number>, as ${CLI} notes lists them`);
    return wrote(notes.filter((_, i) => i !== n - 1));
  }
  if (what === 'for') {
    if (!words) throw new Error(`for which question? ${CLI} notes for "Can my landlord keep my deposit?"`);
    const { goes, says } = along(notes, words);
    if (json) console.log(JSON.stringify({ question: words, notes: goes }));
    else { console.log(withNotes(words, goes)); console.error(`\n${says.replace(/^./, (c) => c.toUpperCase())}. Nothing was sent.`); }
    return;
  }
  if (what) throw new Error(`${CLI} notes takes add, remove or for, and lists them on its own: ${CLI} notes add "I rent an apartment in Texas"`);
  if (has('phone')) {
    if (!notes.length) throw new Error(`there is nothing to take along yet: ${CLI} notes add "I rent an apartment in Texas"`);
    if (!has('paid-by')) throw new Error(`--phone needs the site that holds the locked notes until your phone has them: ${CLI} notes --phone --paid-by orrerynode.com`);
    const site = deskAt(flag('paid-by')), { link: to, until } = await notesTo(notes, site.origin), clock = new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (json) return console.log(JSON.stringify({ link: to, until: new Date(until).toISOString() }));
    if (process.stdout.isTTY) console.log(`\n${qrText(to)}\n`);
    console.log(to);
    console.error(`\n${wrap(`It works once, until ${clock}. The notes were locked on this computer: ${site.host} holds the box until then, and the key is in the link alone. Whoever has the link can open it.`, wide - 1).join('\n')}`);
    return;
  }
  if (json) return console.log(JSON.stringify({ file: notesFile(), notes }));
  if (!notes.length) return console.log(`No notes yet. Write down once what an AI should know about you:\n\n  ${CLI} notes add "I rent an apartment in Texas"\n  ${CLI} notes add "Explain it without jargon" --every\n`);
  const past = pastMost(notesAsWritten(notesFile()));
  console.log(list(notes));
  console.error(`\n${wrap(`They are in ${notesFile()}, which you can edit. ${CLI} ask takes along the ones that have to do with a question.${past ? ` ${past === 1 ? 'One more line is' : `${past} more lines are`} in that file past the ${MOST_NOTES} that are kept, and ${past === 1 ? 'goes' : 'go'} nowhere.` : ''}`, wide - 1).join('\n')}`);
}
/** The key in the listing of the computer at an address, for a signature to be held against. */
const theirKeys = (): ((address: string) => Promise<ListedKey>) => {
  const listedKey = listedOn(rpcConnection(rpc()));
  return async (at) => { const key = await listedKey(at); return key && { key: Buffer.from(key).toString('hex') }; };
};
/** `orrery verify boss.txt`, or a link (answerlink.ts): whether the answers in a saved talk are still what the computers signed. Solana says whose key a
 * signature is, and nobody else is asked. 1 says that one of them is not what was signed. */
async function verifyTalk() {
  const [file, more] = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !['--rpc', '--line'].includes(all[i - 1] ?? '')), json = has('json'), wide = Math.min(process.stdout.columns || 80, 100);
  if (!file || more) throw new Error(`name one saved talk, or a router's record: ${CLI} verify boss.txt`);
  const listed = theirKeys();
  if (existsSync(expand(file)) && isRecord(expand(file))) return verifyRecord(expand(file), listed);
  if (has('line')) throw new Error(`--line goes with the record a router keeps: ${CLI} router --record agent.jsonl`);
  // A link somebody sent has the whole talk in it. Nothing is fetched from where it points to.
  const sent = /^https?:\/\/[^#]+(#answer=.*)$/.exec(file)?.[1], { talk, name } = sent ? { talk: await answerIn(sent), name: 'the link' } : openBook(expand(file));
  if (!talk) throw new Error(sent ? 'there is no answer in that link, or part of it was lost on the way. Ask whoever sent it to copy the whole link' : `${name} is not there, or there is nothing in it`);
  const found = await vouched(talk, listed, ed25519Verify, stoodIn(talk));
  // Whoever gets a link has not read what is in it yet, and anybody can make one: the words are printed where they hold.
  const as = sent ? standsAs(found, talk.turns) : null, words = !!as && SHOWN.has(as), plain = (t: string) => t.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, ''), lines = (t: string) => t.split('\n').flatMap((l) => (l.trim() ? wrap(l, wide - 4) : [''])).map((l) => (l ? `   ${l}` : l)).join('\n');
  if (json) console.log(JSON.stringify({ file: name, answers: found.map((v) => ({ to: v.n, computer: v.address, signedAt: v.at ? new Date(v.at * 1000).toISOString() : null, state: v.state, asked: v.asked, ...(v.less ? { less: true } : {}), ...(v.told ? { told: true } : {}), ...(v.standIns ? { standIns: true } : {}) })) }));
  else {
    for (const v of found) {
      const { q, a } = talk.turns[v.n - 1];
      if (words) console.log(`${v.n}. ${lines(plain(q)).trimStart()}\n\n${lines(plain(a))}\n\n${lines(vouchLine(v))}\n`);
      else console.log(`${sent ? `${v.n}.` : wrap(`${v.n}. ${q.replace(/\s+/g, ' ').slice(0, 200)}`, wide - 1).join('\n')}\n${lines(vouchLine(v))}\n`);
    }
    if (as === 'apart') console.error(`${wrap('Not every answer in the link was given with all that stands above it: they may be from different talks.', wide - 1).join('\n')}\n`);
    if (sent && !words) console.error(`${wrap(as === 'unseen' ? 'What is in the link isn\u2019t printed: there are characters in it that don\u2019t show.' : 'What is in the link isn\u2019t printed: a link can be made by anybody, with anything in it.', wide - 1).join('\n')}\n`);
    console.error(wrap(`${SIGNED_MEANS} The words were checked on this computer, and the keys against the listings on Solana.`, wide - 1).join('\n'));
  }
  if (found.some((v) => v.state !== 'held' || v.asked === 'no') || as === 'unseen') process.exitCode = 1;
}
/** `orrery verify agent.jsonl`: the same for every answer that came through a router with --record, and `--line 57` for one of
 * them in full. */
async function verifyRecord(path: string, listed: (address: string) => Promise<ListedKey>) {
  const name = basename(path), json = has('json'), only = has('line') ? Number(flag('line')) : null, wide = Math.min(process.stdout.columns || 80, 100), found: (Found | Broken)[] = [];
  if (only !== null && !(Number.isSafeInteger(only) && only > 0)) throw new Error('--line takes the number of a line in the file, as grep -n shows it');
  for await (const f of checked(path, listed, ed25519Verify, only)) {
    if (json) console.log(JSON.stringify(f.state === 'broken' ? f : { line: f.line, state: f.state, at: timeOf(f), computer: f.kept.by.address, model: f.kept.model, answer: f.kept.answer, calls: f.kept.calls ?? [] }));
    found.push(f.state === 'broken' ? f : only === null ? { ...f, asked: undefined, kept: { ...f.kept, answer: '', sent: [], calls: [] } } : f);
  }
  const [one] = found;
  if (only !== null && (!one || one.state === 'broken')) throw new Error(`there is no answer in line ${only} of ${name}`);
  if (!json) {
    console.log((only !== null ? step(one as Found) : summary(name, found)).map((l) => (l.startsWith('  ') || only !== null ? l : wrap(l, wide - 1).join('\n'))).join('\n'));
    console.error(`\n${wrap(`${SIGNED_MEANS} It was checked on this computer, and the key of each address against its listing on Solana. The names are only what the file says.${only !== null ? '' : ` That an answer was taken out of the file altogether can't be seen here. One of them in full: ${CLI} verify ${name} --line ${(found.find((f) => f.state !== 'broken') ?? { line: 2 }).line}`}`, wide - 1).join('\n')}`);
  }
  if (found.some((f) => f.state !== 'held')) process.exitCode = 1;
}
/** What the help and the README of this release say to a question. 1 says that they have nothing on it. */
function askDocs() {
  const question = argv.slice(1).filter((a) => !a.startsWith('--')).join(' ').replace(/\r\n?/g, '\n').trim(), json = has('json'), tty = !!process.stdout.isTTY;
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  const manual = manualOf(HELP, readFileSync(new URL('../README.md', import.meta.url), 'utf8'), CLI);
  if (!question) return console.log(json ? JSON.stringify({ version, about: headings(manual) }) : `Ask it something: ${CLI} docs "how do I stop my node"\n\nThe README has these parts:\n${headings(manual).map((h) => `  ${h}`).join('\n')}\n\nEvery command: ${CLI} --help. The whole docs: orrerynode.com/docs`);
  const found = lookIn(manual, question);
  if (json) console.log(JSON.stringify({ version, found: found.map((p) => ({ in: p.name, ...(p.go.endsWith('--help') ? { all: p.go } : {}), says: p.says })) }));
  else if (found.length) console.log(manualText(found, manual.code, process.stdout.columns || 80, tty ? inkOf(process.env) : PLAIN));
  if (!found.length) process.exitCode = 1;
  const more = moreOn(found);
  const say = (l: string) => console.error(process.stderr.isTTY ? wrap(l, Math.min(process.stderr.columns || 80, 100) - 1).join('\n') : l);
  if (!json && found.length) console.error();
  if (!json) say(found.length ? `From the help and the README of ${version}, found on this computer. Nothing was sent.${more.length ? ` All of a command: ${more[0]}.` : ''} Not it? orrerynode.com/docs answers in a sentence.` : `Nothing in the help or the README of ${version} has these words. Try others, or ask at orrerynode.com/docs`);
}
async function askNetwork() {
  const address = askedAbout();
  // Known before anything is asked: a link has the questions and the answers in it, and nothing they were about.
  if (has('link')) for (const f of ['each', 'folder', 'statements', 'was', 'notes', 'look']) if (has(f)) throw new Error(`--link gives you the question and the answer as a link for somebody else, and --${f} does not go with it`);
  if (address) for (const f of ['each', 'folder', 'statements']) if (has(f)) throw new Error(`--${f} reads files on this computer, and ${address} is a page on the web. Ask about the page on its own`);
  if (has('each')) return askEach();
  const effort = effortAsked();
  for (const f of ['columns', 'out']) if (has(f)) throw new Error(`--${f} goes with --each and a folder: ${CLI} ask --each ~/invoices --columns "vendor, date, total" --out invoices.csv`);
  let question = askedIn();
  // A talk in a file goes on where it stopped, with the paper it was about and what stayed here of it.
  // Or one that was had in a browser, or on another computer, by its link: it is kept in a new file here, and goes on.
  const link = has('talk') ? linkIn(flag('talk')) : null, brought = link && await fromDevice(link, process.cwd());
  if (brought && 'notes' in brought) {
    // The other kind of link. It is used up as well, so what came is looked at now where somebody can say yes to it.
    if (has('json') || !process.stdin.isTTY || !process.stdout.isTTY) throw new Error(`that link had notes, and no talk. It is used up, and nothing was kept: make a new one where the notes are, and open it with ${CLI} notes '<link>'`);
    await takeNotes(brought.notes);
    return console.error('\nThat link had notes, and no talk, so nothing was asked.');
  }
  // An answer somebody sent is all in its link, and the link opens as often as it is used. Solana says whose signature it is.
  const theirs = has('talk') && !link ? await fromSomebody(flag('talk'), process.cwd(), theirKeys()) : null;
  if (theirs && !has('json')) process.stderr.write(`${row('talk', `somebody sent you this answer, and not a word of it was changed${{ part: ', but something went with a question that isn\u2019t in the link', apart: ', but not every answer in it was given with all that stands above it' }[theirs.as as string] ?? ''}. It is kept in ${theirs.file}, on this computer`, process.stderr.columns || 80, process.stderr.isTTY ? inkOf(process.env) : PLAIN)}\n`);
  const came = theirs?.file ?? brought?.talk ?? null;
  // Said at once: the link is used up, whatever comes of the question.
  if (brought && !has('json')) process.stderr.write(`${row('talk', `came over from your other device and is kept in ${came}, on this computer. Its link is used up`, process.stderr.columns || 80, process.stderr.isTTY ? inkOf(process.env) : PLAIN)}\n`);
  const book = has('talk') ? openBook(came ?? (flag('talk') && expand(flag('talk')!))) : null, going = book?.talk ?? null, paper = going?.turns.find((t) => t.file)?.file ?? null;
  for (const f of ['folder', 'statements', 'look']) if (book && has(f)) throw new Error(`--${f} does not go with --talk, which keeps one talk and the file it is about`);
  if (going && has('was')) throw new Error(`${book!.name} goes on with what is in it. For another contract, start another talk`);
  if (has('phone') && !book) throw new Error(`--phone goes with --talk and the file the talk is in: ${CLI} ask --paid-by orrerynode.com --talk boss.txt --phone`);
  if (has('phone') && !going && !question) throw new Error(`nothing was said in ${book!.name} yet. Ask something first: ${CLI} ask --paid-by orrerynode.com --talk ${book!.name} --phone "<question>"`);
  if (has('link') && book && !going && !question) throw new Error(`nothing was said in ${book.name} yet. Ask something first: ${CLI} ask --paid-by orrerynode.com --talk ${book.name} --link "<question>"`);
  if (has('link') && (address || paper)) throw new Error(`a link has only the question and the answer in it, and whoever opens it would miss ${address ? 'the page' : 'the file'} they are about. ${paper ? `Send ${book!.name} instead: ${CLI} verify checks it` : 'Ask without --link'}`);
  if (has('phone') && !has('paid-by')) throw new Error(`--phone needs the site that holds the locked talk until your phone has it: ${CLI} ask --paid-by orrerynode.com --talk ${book!.name} --phone`);
  if (has('another') && !going) throw new Error('--another goes with --talk and a talk that has begun: another computer reads it and goes on');
  // Only a pipe or a file is waited for: a program that starts this one may leave its standard input open and empty.
  let from: ReturnType<typeof fstatSync> | null = null;
  try { from = fstatSync(0); } catch { /* it was closed */ }
  const inPipe = from?.isFIFO() || from?.isFile() ? await buffer(process.stdin) : Buffer.alloc(0);
  if (address && inPipe.length) throw new Error('a question goes with a page or with what is in the pipe, and here are both');
  if (address && going) throw new Error(`${book!.name} goes on with what is in it. For another page, start another talk`);
  const web = address ? await pageAt(address) : null, given = web ? Buffer.from(wordsOf(web)) : inPipe;
  if (web && !question && !has('look')) question = 'What does this page say that matters to whoever reads it, in plain words?';
  if (going && given.length) throw new Error(`${book!.name} goes on with what is in it, so nothing goes in the pipe beside it. For another file, start another talk`);
  if (has('statements') && given.length) throw new Error('--statements reads the files in a folder, so nothing goes in the pipe beside it');
  const papers = has('folder') ? await foldersPapers(!!given.length) : null;
  if (papers && !question && !process.stdin.isTTY) throw new Error(`what do you want to know? ${CLI} ask --folder ${flag('folder')} "Which of these renew on their own?"`);
  const months = has('statements') ? await statementsIn(expand(flag('statements') ?? '')) : null;
  const piped = paper ? paper.text : months ? months.text : (kindOf(given) ? await wordsIn(given).catch((e: Error) => { throw new Error(`that file ${e.message}. Save its words as text first`); }) : textIn(given) ?? given.toString('utf8')).trim();
  // The version before this one. What was changed is found here, and stands on top of the newer one.
  const twice = has('was') ? await against(flag('was'), piped) : null;
  if (twice && !question) question = 'What did they change, and what does it mean for me?';
  // A lab report: the results are read here, and nothing else of it goes with any question.
  const lab = twice || months || web || !piped ? null : labsOn(piped);
  if (lab && !question && !going) question = 'What do these results mean, in plain words?';
  // A bank statement: what goes out by itself is found here. With no question of your own only that list goes, and no line of it.
  // Nor does anything but the charges of a medical bill.
  const charged = twice || months || lab || web || !piped ? null : chargesOn(piped), billOnly = !!charged && !question && !going;
  if (billOnly) question = 'What should I ask the billing office about?';
  const books = twice || lab || charged || web || !piped ? null : statementOn(piped), listOnly = !!books && !question && !going;
  const quiet = !question && !going && !twice && piped && !(books && (has('look') || books.found.comes.length || books.found.fixed.length)) ? rowsIn(piped).length : 0;
  if (quiet) throw new Error(`${quiet} lines of a statement, and nothing in them comes back yet. Ask a question about it, or read more months of it together: ${CLI} ask --statements <folder>`);
  if (listOnly) question = 'What could I cancel?';
  const joined = months && [months.files > 1 && `${months.files} statements put together`, months.between && `${months.between === 1 ? 'a payment' : `${months.between} payments`} from one account to another left out`, months.without.length && `no line of a statement in ${months.without.join(', ')}`].filter(Boolean).join(', ');
  const under = (question || going) && piped ? twice?.text ?? lab?.text ?? (billOnly ? charged.ask : charged?.text) ?? (listOnly ? books.list : books?.text) ?? piped : undefined;
  if (has('link') && under) throw new Error('a link has only the question and the answer in it, and whoever opens it would miss the file they are about. Ask without --link, or put what matters into the question');
  if (piped && !question && !going) question = piped;
  // What is in the file is known before the question is read: a firm the file names in full may be one word in the question.
  const kept = has('keep-names') || going?.names || paper?.hidden ? keeper(paper?.hidden) : null, about = under && kept && !charged ? kept.out(under) : under;
  if (kept) for (const t of going?.turns ?? []) { kept.out(t.q); kept.out(t.a); }
  // A whole folder: what goes along is picked for each question, from the papers read above.
  const shelf = papers ? aboutFolder(papers, kept) : null;
  // What you keep about yourself goes with a question on its own, and is said first. It goes by itself only where somebody
  // typed the question and reads that line: a program that runs this has to ask for it.
  const alone = !piped && !shelf && !going, typedHere = !has('json') && !!process.stdin.isTTY && (has('look') || (!!process.stdout.isTTY && !!process.stderr.isTTY));
  if (has('notes') && !alone) throw new Error('--notes goes with a question on its own, written after the command. One about a file, a page or a talk goes without your notes, and so does whatever comes in a pipe');
  // And never in a link for somebody else.
  const own = alone && !has('no-notes') && !has('link') && (has('notes') || typedHere) ? ownNotes() : [];
  if (has('notes') && !own.length) throw new Error(`there are no notes on this computer yet: ${CLI} notes add "I rent an apartment in Texas"`);
  // Somebody at a terminal who sends the answer into a file looks like a program from here, and would miss them.
  const stayed = alone && !own.length && !has('no-notes') && !has('link') && !has('json') && !!process.stdin.isTTY && !!process.stderr.isTTY && ownNotes().length > 0;
  if (shelf && has('look')) {
    if (!question) throw new Error(`--look shows what would go with a question, so ask one: ${CLI} ask --look --folder ${flag('folder')} "\u2026"`);
    const parts = shelf.picks(question)(has('paid-by') ? SITE_PARTS : ROUTER_PARTS);
    console.log(`${kept ? kept.out(question) : question}\n\n${parts}`);
    process.stderr.write(`\n${shelf.went().map((w) => `[${w.n}]  ${w.name}`).join('\n')}${kept?.list().length ? `\n\n${kept.list().map((h) => `${h.as}  ${h.show}`).join('\n')}` : ''}\n\nNothing was sent. ${readIn(papers!)}.${kept ? ' It can miss a name: look before you ask.' : ''}\n`);
    return;
  }
  // Found here, before anything is sent, and shown whatever is asked.
  const early = going || twice || lab || charged || books ? [] : contractLines(under ?? (has('look') ? piped : ''));
  if (has('look')) {
    const mine = own.length && question ? along(own, question) : null, notesSay = mine && (mine.goes.length || has('notes')) ? `${mine.says.replace(/^./, (c) => c.toUpperCase())}. ` : '';
    if (!kept) {
      if (mine) {
        console.log(withNotes(question, mine.goes));
        process.stderr.write(`\n${notesSay}Nothing was sent.\n`);
        return;
      }
      if (twice) {
        if (twice.found.changes.length) console.log(changesText(twice.found, process.stdout.columns || 80, process.stdout.isTTY ? inkOf(process.env) : PLAIN));
        process.stderr.write(`${twice.found.changes.length ? '\n' : 'Nothing was changed. '}${sameIn(twice.found)}. Compared on this computer, word by word. Nothing was sent.\n`);
        return;
      }
      if (lab) {
        if (lab.found.out.length) console.log(resultsText(lab.found, process.stdout.columns || 80, process.stdout.isTTY ? inkOf(process.env) : PLAIN));
        process.stderr.write(`${lab.found.out.length ? '\n' : ''}${resultsIn(lab.found).replace(/^./, (c) => c.toUpperCase())}. Each number was held against the range printed beside it, on this computer. Nothing was sent. It can miss a test, and it doesn't know how much any of it matters.\n`);
        return;
      }
      if (charged) {
        if (charged.found.ask.length) console.log(worthText(charged.found, process.stdout.columns || 80, process.stdout.isTTY ? inkOf(process.env) : PLAIN));
        process.stderr.write(`${charged.found.ask.length ? '\n' : ''}${worthIn(charged.found).replace(/^./, (x) => x.toUpperCase())}. Found on this computer by dates, codes and sums. Nothing was sent. That something is in this list doesn't make it wrong, and it can miss a line.\n`);
        return;
      }
      if (books) {
        console.log(goesOutText(books.found, process.stdout.columns || 80, process.stdout.isTTY ? inkOf(process.env) : PLAIN));
        process.stderr.write(`\n${goesOutIn(books.found).replace(/^./, (c) => c.toUpperCase())}. Found in ${books.found.rows} lines on this computer, by dates and amounts${joined ? ` (${joined})` : ''}. Nothing was sent. It can miss a charge that changes a lot.\n`);
        return;
      }
      if (web && !early.length) {
        console.log(piped);
        process.stderr.write(`\nThe words of the page at ${web.host}, as this computer read them. No question was sent.\n`);
        return;
      }
      if (!early.length) throw new Error('--look goes with --keep-names: it prints your words as they would leave this computer, and sends nothing. With a contract, a bank statement, a lab report or a hospital bill piped in it needs no other flag, and prints what this computer finds in it');
      console.log(linesText(early, process.stdout.columns || 80));
      process.stderr.write('\nPicked out on this computer, by the words such lines are written with. Nothing was sent. It can miss one, so read the rest too.\n');
      return;
    }
    console.log([kept.out(withNotes(question, mine?.goes ?? [])), about].filter(Boolean).join('\n\n'));
    process.stderr.write(`\n${kept.list().map((h) => `${h.as}  ${h.show}`).join('\n') || 'no names or numbers were found'}\n\n${notesSay}Nothing was sent. It can miss a name: look before you ask.\n`);
    return;
  }
  const talk = !question && !!process.stdin.isTTY && !!process.stdout.isTTY;
  const site = has('paid-by') ? deskAt(flag('paid-by')) : null, mine = site ? inviteTo(site) : null, json = has('json');
  if (!site && has('invite')) throw new Error(NO_SITE);
  if (!site && has('holder')) throw new Error('--holder goes with --paid-by and a site that answers the holders of a token');
  if (!site && has('pay')) throw new Error('--pay goes with --paid-by and a site that charges for its answers. Your own router pays from its own wallet');
  /** A talk that only changes devices: nothing is asked, so nothing is looked up. */
  const moves = !question && !!going && (has('phone') || has('link') || (!!came && !talk));
  if (!question && !talk && !moves) throw new Error(`usage: ${CLI} ask "<question>" [--paid-by <site>] [--model <id>] [--json]`);
  if (site && has('private')) throw new Error('--private needs your own router, which checks the enclave itself. With --paid-by the question is sealed to the node that answers');
  const wide = process.stderr.columns || 80, ink = process.stderr.isTTY ? inkOf(process.env) : PLAIN;
  const said = (label: string, t: string) => { if (!json) process.stderr.write(`${row(label, t, wide, ink)}\n`); };
  /** The talk as it stands, for another device: the link, and in a terminal the code of it to point a phone at. */
  const phone = async (talk: Talk) => {
    const { link: to, until } = await toDevice(talk, site!.origin), clock = new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (json) return { link: to, until: new Date(until).toISOString() };
    if (process.stderr.isTTY) process.stderr.write(`\n${qrText(to)}\n\n`);
    said('phone', `${process.stderr.isTTY ? 'point its camera at the code, or open' : 'open'} ${to}`);
    said('works', `once, until ${clock}. The talk was locked on this computer: ${site!.host} holds the box until then, and the key is in the link alone. Whoever has the link can open it`);
    return null;
  };
  /** The same for somebody else: the words are in the link, with the signature under them. */
  const sent = async (talk: Talk) => {
    const to = await toSend(talk);
    if (json) return { answerLink: to };
    said('link', to);
    said('in it', `${talk.turns.length > 1 ? `the talk, ${allOf(talk.turns.length)} questions and answers` : 'the question and the answer'}${talk.names ? ', with the stand-ins and not the names' : ''}, signed by the computer that gave ${talk.turns.length > 1 ? 'them' : 'it'}. Whoever opens it sees whether a word was changed. orrerynode.com gets none of it`);
    return null;
  };
  if (moves) {
    const gives = { ...(has('phone') ? await phone(going!) : null), ...(has('link') ? await sent(going!) : null) };
    if (json) console.log(JSON.stringify({ ...(came ? { talk: came } : {}), ...gives }));
    else if (came && !has('phone') && !has('link')) said('go on', `${CLI} ask --paid-by ${site?.host ?? 'orrerynode.com'} --talk ${came} "<your next question>"`);
    return;
  }
  let went: Note[] = [];
  let page: ReturnType<typeof forTerminal> | null = null;
  const put = (d: string) => { if (page) page.add(d); else if (!json) process.stdout.write(d); };
  // The answer speaks of stand-ins. The names go back into it here.
  let back: ReturnType<Keeper['back']> | null = null;
  // And of numbers, where it is about a folder: the names of the files go back in as well.
  let named: ReturnType<NonNullable<typeof shelf>['named']> | null = null;
  const show = (d: string) => { const t = back ? back.more(d) : d; put(named ? named.more(t) : t); }, shown = () => { const t = back?.end() ?? ''; put(named ? named.more(t) + named.end() : t); back = named = null; };
  const sends = () => { if (!shelf) return; named = shelf.named(); said('sends', sendsIn(shelf.last())); const more = moreIn(shelf.last()); if (more) said('note', more); };
  /** What was asked and answered, as it goes out again. */
  const before = () => (kept ? turns.map((t) => ({ q: kept.again(t.q), a: kept.again(t.a) })) : turns);
  const stays = () => { if (kept) said('kept here', kept.said() ? `${kept.said()}. The node reads stand-ins such as ${standsFor(kept.list())}` : 'nothing: no names or numbers were found'); };
  const conn = rpcConnection(rpc());
  const listedKey = listedOn(conn), purse = purseOf(conn), paidKey = site ? bookTo(site) : null, holding = site && !paidKey ? await holdingTo(site) : null;
  const turns: Turn[] = (going?.turns ?? []).map(({ q, a, signed }) => ({ q, a, signed }));
  if (site && /:private$/.test(going?.heard.model ?? '')) throw new Error(`the model in ${book!.name} ran inside an enclave, and only your own router checks one. Go on without --paid-by`);
  if (stayed) said('notes', 'stay here, since the answer goes into a file. --notes takes along the ones that fit');
  if (going) said('talk', `${book!.name} from ${plain(going.on)}, ${turns.length === 1 ? '1 question' : `${turns.length} questions`} so far`);
  if (web) said('page', `${web.host}, ${web.text.split(/\s+/).length.toLocaleString('en-US')} words. This computer opened it, and its address stays here`);
  if (twice && !json) {
    said('contract', `${twice.found.changes.length === 1 ? '1 clause is' : `${twice.found.changes.length || 'no'} clauses are`} different from ${basename(flag('was')!)}, found on this computer`);
    if (twice.found.changes.length) process.stderr.write(`\n${changesText(twice.found, wide - 2, ink).replace(/^(?=.)/gm, '  ')}\n\n`);
  }
  if (lab && !json && !going) {
    said('found', `${resultsIn(lab.found)}, found on this computer`);
    if (lab.found.out.length) process.stderr.write(`\n${resultsText(lab.found, wide - 2, ink).replace(/^(?=.)/gm, '  ')}\n\n`);
    said('sends', 'the tests, numbers and ranges. No other line of it goes');
  }
  if (charged && !json && !going) {
    said('found', `${worthIn(charged.found)}, found on this computer`);
    if (charged.found.ask.length) process.stderr.write(`\n${worthText(charged.found, wide - 2, ink).replace(/^(?=.)/gm, '  ')}\n\n`);
    said('sends', billOnly ? 'what is worth asking about, and no other line of the bill' : 'the charges, codes and sums. No other line of the bill goes');
  }
  if (books && !json && !going) {
    if (joined) said('read', joined);
    said('found', `${goesOutIn(books.found)}, found on this computer`);
    process.stderr.write(`\n${goesOutText(books.found, wide - 2, ink).replace(/^(?=.)/gm, '  ')}\n\n`);
    if (listOnly) said('sends', 'what could be cancelled, and none of the lines of the statement');
  }
  if (papers && !json) {
    said('folder', readIn(papers));
    const not = notIn(papers);
    if (not) said('left out', not);
  }
  if (early.length && !json) {
    said('contract', `${early.length} lines people tend to read too late, found on this computer`);
    process.stderr.write(`\n${linesText(early, wide - 2).replace(/^(?=.)/gm, '  ')}\n\n`);
  }
  /** The computer that heard the conversation, and which goes on with it. */
  let heard: Heard | null = going?.heard ?? null, over = has('another');
  // The computers that have answered the first question of the conversation. `/another` asks it of one that has not.
  let answered: string[] = heard ? [heard.address] : [];
  let also = going?.also ?? [];
  /** Why a kept talk did not go on, and what to do about it. */
  const orAnother = (e: Error): never => {
    const by = /asks for one node by name, and (\S+), which pays/.exec(e.message)?.[1], gone = site ? /A follow-up goes to no other computer/.test(e.message) : e instanceof Refused && [404, 502, 503].includes(e.status);
    if (!book || !heard || over) throw e;
    if (by) throw new Error(`your router asks through ${by}, which picks the computer itself. Go on through the site: ${CLI} ask --talk ${book.name} --paid-by ${by} "<your next question>"`);
    throw gone ? new Error('the computer that heard the rest is not answering right now, so nothing was asked. With --another another computer reads the talk and goes on') : e;
  };
  const bySite = async (q: string, again: boolean) => {
    const past = again ? null : heard, picks = shelf?.picks(q, again ? undefined : turns.at(-1)?.q);
    if (kept) picks?.(SITE_PARTS);
    const r = await askSite({
      site: site!, ...mine!.with, ...(paidKey ? { pass: paidKey } : holding ? { pass: holding.pass } : {}), question: kept ? kept.out(q) : q, ...(picks ? { attached: picks } : about ? { attached: about } : {}), ...(shelf || kept?.note() ? { note: [shelf && FOLDER_NOTE, kept?.note()].filter(Boolean).join(' ') } : {}), model: (over ? null : past?.model) ?? flag('model') ?? null, ...(effort ? { effort } : {}), listedKey, get: fetchPeer, ...(purse ? { pay: purse.forOne() } : {}), ...(past ? { past: { node: over ? null : past.address, turns: before() } } : {}), ...(again || over ? { answered } : {}),
      on: (e) => {
        if (e.t === 'text') return show(e.d);
        said('asking', `${e.name}, ${e.outside ? `a computer ${site!.host} does not run` : `a node ${site!.host} runs itself`}`);
        said('sealed', e.onChain ? 'on this computer, to the key in its listing on Solana' : 'on this computer. Solana could not be read to check the key');
        if (e.parts) said('sent', `${e.parts} of what you gave it, the parts closest to your question`);
        sends();
        stays();
        back = kept?.back() ?? null;
        if (!json) process.stderr.write('\n');
      },
    }).catch(orAnother);
    mine!.took();
    shown();
    put('\n');
    if (!json) process.stderr.write('\n');
    if (r.charged) said('paid', `$${r.charged.usd} from your wallet to ${site!.host}, which carried a box it could not open. ${r.node.name} does not learn who paid`);
    else if (paidKey) said('paid', `one answer of ${paidKey.gift ? 'what you were given' : 'your key'}, ${(paidKey.left() ?? 0).toLocaleString('en-US')} left. ${site!.host} carried a box it could not open and does not know which key it was`);
    else said('paid', r.cost ? `$${r.cost} by ${site!.host}. It carried a box it could not open` : `by ${site!.host}, with its next answer`);
    if (r.charged) said('on Solana', r.charged.transaction);
    if (r.unsure) said('note', `${site!.host} could not find out whether your payment is on Solana yet. Your wallet shows it when it is`);
    if (holding) said('holder', `${holding.book.held()?.passes.length ?? 0} of ${holding.held.asks} questions left today. The pass that went with this one does not say whose it is`);
    if (r.cut) said('cut', `${site!.host} pays for ${r.answerTokens.toLocaleString('en-US')} tokens an answer. Your own router has no such limit: ${CLI} router`);
    if (r.dropped) said('note', 'the start of this conversation no longer fits the box, so the node did not get it again');
    // The file speaks of orrerynode.com, and another site only knows which computers are its own.
    heard = { name: plain(r.node.name), address: r.node.address, model: r.model, outside: r.outside && site!.host === 'orrerynode.com' };
    if (r.signed) r.signed.by = heard;
    over = false;
    if (!past) answered = [...answered, r.node.address];
    return { ...r, ...(kept ? { answer: kept.whole(r.answer), keptHere: kept.list().length } : {}), paidBy: site!.host };
  };
  const byRouter = async (q: string) => {
    const at = (flag('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`).replace(/\/$/, '');
    const models = await routerModels(at);
    if (!models) throw new Error(`no router answers at ${at}. Start yours with ${startRouter(!!walletFlag())}, or let a site pay for the answer: ${CLI} ask --paid-by orrerynode.com "<question>"`);
    const last = book && !over ? heard : null, priv = has('private') || (!!book && /:private$/.test(heard?.model ?? '')), named = flag('model') ?? last?.model ?? pickModel(models, { private: priv }), refused = priv ? privateRefusal(models, named) : null;
    if (refused) throw new Error(refused);
    if (!named) throw new Error(`the router lists no model yet; see ${CLI} models`);
    const model = priv && !/:/.test(named) ? `${named}:private` : named;
    const beside = shelf ? shelf.picks(q, turns.at(-1)?.q)(ROUTER_PARTS) : about, asked = kept ? kept.out(q) : q, note = [shelf && FOLDER_NOTE, kept?.note()].filter(Boolean).join(' ');
    sends();
    stays();
    back = kept?.back() ?? null;
    const goes = [...(note ? [{ role: 'system', content: note }] : []), ...before().flatMap((t) => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]), { role: 'user', content: beside ? `${asked}\n\n${beside}` : asked }];
    const { text, receipt, signed } = await askRouter(at, model, goes, (d) => show(plain(d)), last ? { 'x-orrery-provider': last.address } : {}, { ...(book || talk || has('link') ? { signed: true } : {}), ...(effort ? { reasoning_effort: effort } : {}) }).catch(orAnother);
    const answer = kept ? kept.whole(text) : text;
    heard = receipt && { name: plain(receipt.node ?? '') || `${receipt.provider.slice(0, 6)}\u2026`, address: receipt.provider, model: /:private$/.test(model) ? model : receipt.model, outside: false };
    over = false;
    // Whose key it is gets looked up when somebody checks the file, and here the router has sealed the question to it.
    const sig = heard && signed ? await signatureOf(signed, { ...heard, node: readSigned(signed)?.key ?? '' }, text, goes, ed25519Verify) : null;
    if (!answer.trim()) throw new Error('the answer was empty. Ask again, or name another model with --model');
    shown();
    put('\n');
    if (!json) process.stderr.write('\n');
    said('paid', receipt?.paidBy ? `$${receipt.cost} by ${receipt.paidBy} to ${receipt.node ?? 'the node that answered'}` : `$${receipt?.cost ?? '?'} from your wallet to ${receipt?.node ?? 'the node that answered'}${receipt?.enclave ? ', sealed to its enclave' : ''}`);
    return { answer, ...(sig ? { signed: sig } : {}), model: receipt?.model ?? model, node: { name: receipt?.node ?? null }, cost: receipt?.cost ?? null, paidBy: null };
  };
  /** Everything said so far, with the file it is about, the way it is kept. */
  const asTalk = (): Talk => {
    const had = paper ?? (under ? { name: web ? `The page at ${web.host}` : 'Pasted text', text: twice?.text ?? piped, ...(twice ? { twice: true as const } : {}) } : null), file = had && { ...had, ...(kept ? { hidden: kept.all() } : {}) };
    return { on: dayOf(new Date()), heard: heard!, turns: turns.map((t, i) => (i || !file ? t : { ...t, file })), also, ...(kept ? { names: true as const } : {}) };
  };
  const once = async (typed: string, again = false) => {
    // Another computer is asked the very words the first one was, with the notes under them already.
    const mine = own.length && !turns.length ? along(own, typed) : null, q = withNotes(typed, mine?.goes ?? []);
    if (!again) went = mine?.goes ?? [];
    // Also for a program that asked for them, on the way that isn't its answer.
    if (mine && (went.length || has('notes'))) process.stderr.write(`${row('notes', mine.says, wide, ink)}\n`);
    page = !json && process.stdout.isTTY ? forTerminal(process.stdout.columns || 80, (s) => process.stdout.write(s), inkOf(process.env) !== PLAIN) : null;
    const first = heard, r = await (site ? bySite(q, again) : byRouter(q)).finally(() => page?.end());
    if (again && first) also = [...also, { ...first, text: turns[0].a, signed: turns[0].signed }];
    // Another computer's answer takes the place of the last one: from here the conversation is with that computer.
    turns.splice(again ? 0 : turns.length, turns.length, { q, a: r.answer.trim(), signed: r.signed });
    if (book && !heard) said('talk', 'not kept: the router does not say which computer answered');
    else if (book && heard) {
      const signed = await keepTalk(book.path, asTalk());
      said('talk', `kept in ${book.name} on this computer${signed ? ', signed by the computer that answered' : ''}`);
    }
    return r;
  };
  if (!talk) {
    const r = await once(question);
    // The amounts of money in the answer, looked up in the file. What the model added up itself is not in there.
    const held = shelf?.held(r.answer), from = shelf ? shelf.sent() : under, whole = held ? held.whole : twice ? `${twice.text}\n${piped}` : piped, answer = held ? held.answer : r.answer;
    const looked = from ? lookUp(answer, whole, from, question) : null;
    const place = shelf ? 'in the files' : charged ? 'on the bill' : months ? 'on the statements' : books ? 'on the statement' : twice || early.length ? 'in the contract' : 'in the file';
    if (looked) said('amounts', lookedLine(looked, place, 'this computer'));
    // And what it puts in quotation marks, word for word.
    const quoted = from ? lookUpQuotes(answer, whole, from) : null;
    if (quoted) said('quotes', quotedLine(quoted, twice ? VERSIONS : place));
    // And its dates, counted from the ones the file and the question name.
    const dated = held ? lookUpDaysOf(held.lines, held.files, question) : from ? lookUpDays(answer, whole, from, question) : null;
    if (dated) said('dates', datedLine(dated, place));
    const gives = has('phone') && heard ? await phone(asTalk()).catch((e: Error) => { said('not sent', e.message); return { notSent: e.message }; }) : null;
    const goes = has('link') ? await (heard ? sent(asTalk()) : Promise.reject(new Error('the router does not say which computer answered'))).catch((e: Error) => { said('no link', e.message); return { noLink: e.message }; }) : null;
    if (json) console.log(JSON.stringify({ ...r, ...gives, ...goes, ...(went.length ? { notes: went.map((n) => n.t) } : {}), ...(shelf ? { answer: sourcedText(r.answer, shelf.went()), read: papers!.docs.length, sent: shelf.last().went.map((w) => ({ file: w.name, parts: w.parts.length, whole: w.whole })) } : {}), ...(looked ? { amounts: looked.amounts.map(({ written, is }) => ({ amount: written, inFile: is === null, ...(is === null ? {} : { is: typeof is === 'string' ? is : is.sum }) })) } : {}), ...(quoted ? { quotes: quoted.quotes.map(({ said: quote, is }) => ({ quote, inFile: is === 'there', ...(typeof is === 'object' ? { file: is.file } : {}) })), ...(quoted.clauses.length ? { noSuchClause: quoted.clauses } : {}) } : {}), ...(dated ? { dates: dated.days.map(({ written, is, weekday }) => ({ date: written, inFile: is === null, ...(is === null ? {} : { is: typeof is === 'string' ? is : 'way' in is ? is.way : is.off }), ...(weekday ? { weekday: weekday.is, weekdayInAnswer: weekday.said } : {}) })) } : {}), ...(early.length ? { contract: early.map((c) => ({ kind: c.k, clause: c.at || null, line: c.say })) } : {}), ...(books ? { statement: forJson(books.found) } : {}), ...(lab ? { labs: lab.found.tests.map((t) => ({ test: t.name, value: t.value, unit: t.unit || null, range: t.range || null, against: t.side ?? 'inside' })) } : {}), ...(charged ? { bill: { sum: charged.found.sum / 100, worth: charged.found.worth / 100, ask: charged.found.ask.map((a) => ({ charge: a.name, code: a.code ?? null, about: a.cents / 100, why: a.say })), lines: charged.found.items.length } } : {}), ...(twice ? { changes: twice.found.changes.map((c) => ({ how: c.how, clause: c.at || null, was: without(c.words, '+') || null, now: without(c.words, '-') || null })) } : {}) }, null, 1));
    return;
  }
  console.log(`Ask anything${papers ? ` about ${papers.docs.length === 1 ? 'the file' : `the ${papers.docs.length.toLocaleString('en-US')} files`} in ${flag('folder')}` : ''}. ${site ? 'Each question is sealed on this computer. ' : ''}An empty line ends it, and ${book ? `the talk is kept in ${book.name}` : 'nothing is kept'}${site ? '.\nAfter an answer, /another asks the same question of another computer, /phone goes on with the talk on your phone, and /link makes a link of the whole talk for somebody else' : ''}\n`);
  // A talk can come from somebody else, and a terminal does what some characters tell it to.
  if (turns.length) console.log(`> ${plain(turns.at(-1)!.q)}\n\n${plain(turns.at(-1)!.a)}\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => { rl.close(); process.exit(0); });
  try {
    for (;;) {
      const q = (await rl.question('> ')).trim();
      if (!q) return;
      process.stdout.write('\n');
      const why = q === '/another' ? noOther({ site: !!site, turns }) : q === '/phone' && !site ? `your router pays here, and /phone needs a site to hold the locked talk: ${CLI} ask --paid-by orrerynode.com --talk <file> --phone` : q === '/phone' && (!heard || !turns.length) ? 'ask something first, and then /phone takes it along' : q === '/link' && (!heard || !turns.length) ? 'ask something first, and then /link makes one of the answer' : null;
      if (why) said('note', why);
      else if (q === '/phone') await phone(asTalk()).catch((e: Error) => said('not sent', e.message));
      else if (q === '/link') await sent(asTalk()).catch((e: Error) => said('no link', e.message));
      else await once(q === '/another' ? turns[0].q : q, q === '/another').catch((e: Error) => said('no answer', e.message));
      process.stdout.write('\n');
    }
  } finally {
    rl.close();
  }
}

/** The wallet a desk pays from: a key file, or the key itself in ORRERY_WALLET_KEY. */
function deskWallet(): string | Keypair {
  // A host hands secrets over as environment variables. This one is read once and not passed on to anything started here.
  const secret = process.env.ORRERY_WALLET_KEY?.trim();
  delete process.env.ORRERY_WALLET_KEY;
  const walletPath = secret && !has('wallet') ? undefined : walletFlag();
  if (!walletPath && !secret) throw new Error(`a desk pays for the answers, so it needs a wallet with some USDC and a little SOL. ${CLI} wallet new makes one`);
  return walletPath ? expand(walletPath) : keypairIn(secret!, 'ORRERY_WALLET_KEY');
}

/** `orrery desk invite ana bo`: the line to send each of them. It reads the wallet and nothing else. */
function deskInvite() {
  const said = argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
  if (!said.length) throw new Error(`usage: ${CLI} desk invite <name> [<name> \u2026] --at <the https address people reach your desk at>`);
  const names = membersFrom(said.flatMap((n) => n.split(',')));
  let at = 'desk.example.com';
  if (has('at')) {
    try { const u = deskAt(flag('at')); at = u.protocol === 'https:' ? u.host : u.origin; } catch (e) { throw new Error((e as Error).message.replaceAll('--paid-by', '--at')); }
  }
  const wallet = deskWallet(), key = typeof wallet === 'string' ? loadKeypair(wallet) : wallet;
  const lines = names.flatMap((n) => [n, `  npx -y orrery-node router --paid-by ${at} --invite ${inviteFor(key, n)}`, '']);
  console.log(`Send each person their own line${has('at') ? '' : `. ${at} stands for the address people reach your desk at, and --at fills it in`}:

${lines.join('\n')}
Their AI tools then use http://127.0.0.1:${ROUTER_PORT}/v1, and your wallet pays. The invite is kept on their computer, so it is typed once.

The desk answers them while it runs with --members ${names.join(',')}
Start it again without a name and that invite opens nothing any more. A new one for the same person is a new name, like ${names[0].slice(0, 30)}-2.`);
}

async function runDesk() {
  const slip = slipIn(argv.slice(1));
  if (slip) throw new Error(slip);
  const wallet = deskWallet();
  const proxy = flag('behind-proxy'), behindProxy = has('behind-proxy') && (proxy && !proxy.startsWith('--') ? proxy : true);
  if (typeof behindProxy === 'string' && !/^[a-z][a-z0-9-]*$/i.test(behindProxy)) throw new Error('--behind-proxy takes the name of the header your proxy writes the visitor\u2019s address in, like CF-Connecting-IP');
  const listed = (name: string) => (flag(name) ?? '').split(',').map((x) => x.trim()).filter(Boolean), amount = (name: string) => (has(name) ? { value: Number(flag(name)) } : null);
  const port = Number(flag('port', process.env.PORT || String(DESK_PORT))), host = flag('host', '127.0.0.1')!, origins = listed('origin').map(originFrom), models = listed('model'), members = has('members') ? listed('members') : null;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error('--port is a number from 0 to 65535');
  const charge = amount('charge')?.value, perAnswer = amount('per-answer')?.value ?? Math.min(0.01, charge || 0.01), perDay = amount('per-day')?.value ?? 1, perVisitor = amount('per-visitor')?.value ?? (charge === undefined ? PER_VISITOR : PER_PAYER);
  const say = (text: string) => console.log(process.stdout.isTTY ? inWords(text, process.stdout.columns || 80) : text), log = say;
  const desk = await startDesk({ wallet, home: home('desk'), rpc: rpc(), mint: mint().toBase58(), origins, models, ...(members ? { members } : {}), ...(has('holders') ? { holders: flag('holders') ?? '' } : {}), ...(has('holder-questions') ? { holderQuestions: flag('holder-questions') ?? '' } : {}), ...(charge === undefined ? {} : { charge }), ...(has('prepaid') ? { prepaid: true } : {}), ...(has('pictures') ? { pictures: flag('pictures') && !flag('pictures')!.startsWith('--') ? listed('pictures') : true as const } : {}), ...(has('burn') ? { burn: Number(flag('burn')) } : {}), ...(has('to-holders') ? { toHolders: Number(flag('to-holders')) } : {}), ...(has('not-to') ? { notTo: listed('not-to') } : {}), perAnswer, perDay, perVisitor, ...(has('deposit') ? { deposit: Number(flag('deposit')) } : {}), ...(has('at-once') ? { atOnce: Number(flag('at-once')) } : {}), ...(has('longest-question') ? { longestQuestion: Number(flag('longest-question')) } : {}), ...(has('longest-answer') ? { longestAnswer: Number(flag('longest-answer')) } : {}), ...(has('refresh') ? { refresh: Number(flag('refresh')) } : {}), log });
  const server = serveDesk(desk, { behindProxy, log });
  await new Promise<void>((up, no) => server.once('error', no).listen(port, host, up)).catch(async (e: NodeJS.ErrnoException) => {
    await desk.close();
    throw e.code === 'EADDRINUSE' ? new Error(`port ${port} is taken. Name another one with --port`) : e;
  });
  onStop(async () => {
    server.close();
    await desk.close();
  });
  const at = `http://${host.includes(':') ? `[${host}]` : host === '0.0.0.0' ? '127.0.0.1' : host}:${(server.address() as AddressInfo).port}`, offers = desk.offers();
  say(`your desk is open at ${at}. It pays from ${desk.wallet}: up to $${perAnswer} an answer, $${perDay} a day and ${perVisitor} question${perVisitor === 1 ? '' : 's'} an hour from ${members ? 'each person' : 'one visitor'}`);
  say(`a question may be ${desk.longest.question / 1024} KB long and an answer ${desk.longest.answer.toLocaleString('en-US')} tokens`);
  say(offers.nodes ? `${offers.nodes} node${offers.nodes === 1 ? '' : 's'} can answer now, with ${offers.models.slice(0, 6).join(', ')}${offers.models.length > 6 ? ` and ${offers.models.length - 6} more` : ''}` : `no node can answer for this desk right now${models.length ? ` with ${models.join(', ')}` : ''}. It keeps looking`);
  if (desk.holders) say(`
Holders ask here and your wallet pays: ${desk.holders}. A wallet shows once a day what it holds, and then asks with passes that say a holder is asking and not which one. Try it: open ${at}, or from a terminal:
  ${CLI} ask --paid-by ${at} --holder <keypair.json> "What is a payment channel?"

Put it on a page, with the https address people reach this desk at:
  <script type="module" src="https://example.com/ask.js"></script>
  <orrery-ask holders></orrery-ask>
${origins.length ? `Pages at ${origins.join(' and ')} may ask.` : 'No website may ask yet. Name yours with --origin https://example.com'}`);
  if (desk.charge) return say(`
${desk.holders ? 'Everybody else' : 'Whoever asks'} pays $${desk.charge} an answer into that wallet, in USDC on Solana with x402. Nothing is charged when no answer comes${desk.burn ? `
${desk.burn}% of every payment buys $OREY and burns it, once ten cents have come together` : ''}${desk.toHolders ? `
${desk.toHolders.percent}% of every payment goes to the people who hold ${desk.toHolders.token}, in USDC. It is divided once a day, from a dollar` : ''}

Ask it from a terminal, with another wallet:
  ${CLI} ask --paid-by ${at} --pay <keypair.json> "What is a payment channel?"
${desk.keys ? `
Or buy answers in advance, as a key: ${desk.keys.map((k) => `${k.answers.toLocaleString('en-US')} for $${k.usd}`).join(', ')}
  ${CLI} key buy ${desk.keys[0].answers} --at ${at} --pay <keypair.json>
${has('pictures') ? `They draw as well: ${CLI} draw "a paper boat on a flooded street at dawn" --key
` : ''}` : ''}
Or from a program, with any x402 client: open ${at} to see how
`);
  if (desk.holders) return say('');
  if (members) return say(`
Only the people named with --members may ask, each with an invite of their own. This prints the line to send them:
  ${CLI} desk invite <name> --at <the https address people reach this desk at>
`);
  say(`
Try it: open ${at}

Put it on a page, with the https address people reach this desk at:
  <script type="module" src="https://example.com/ask.js"></script>
  <orrery-ask></orrery-ask>
${origins.length ? `Pages at ${origins.join(' and ')} may ask.` : 'No website may ask yet. Name yours with --origin https://example.com'}

Or ask it from a terminal:
  ${CLI} ask --paid-by ${at} "What is a payment channel?"
`);
}

const onComputer = () => ({ platform: process.platform, home: homedir(), uid: process.getuid?.() ?? 0, run: (c: string[]) => new Promise<Ran>((done) => execFile(c[0], c.slice(1), (e, out, err) => done({ code: e ? (typeof e.code === 'number' ? e.code : null) : 0, said: `${err || out || (e?.message ?? '')}`.trim().split('\n')[0] ?? '' }))) });

/** Whether the node these settings are for answers on this computer. */
const nodeAnswers = async (config: string): Promise<boolean> => {
  try {
    const listen = (JSON.parse(readFileSync(config, 'utf8')) as { listen?: number }).listen ?? PROVIDER_PORT;
    return await answersHere(listen);
  } catch {
    return false;
  }
};

/** Waits until a node that was told to stop has: it finishes its answers first, and holds its port until then. */
const gone = async (config: string) => {
  for (const until = Date.now() + STOP_MS + 7_000; Date.now() < until && (await nodeAnswers(config)); ) await new Promise((r) => setTimeout(r, 250));
};

/** Set while a node the computer kept on makes room for the one this command starts: what it ran, what this command took
 * over from it, and how it comes back when the new one does not get there. */
let moving: { from: string | null; kept: string[]; settled: () => void } | null = null;

/** Stops the node the computer keeps on, to be replaced. However this command ends before the new one answers, by an
 * error or by Ctrl-C, the old one is put back: a node that was on does not stay off because an update failed. */
async function makeRoom(file: string, from: string | null, kept: string[], config: string) {
  const manager = managerOf(process.platform)!, text = readFileSync(file, 'utf8');
  await alwaysOff(onComputer());
  await gone(config);
  const undo = () => {
    const back = putBack({ manager, file, text, uid: process.getuid?.() ?? 0, run: (c) => spawnSync(c[0], c.slice(1), { stdio: 'ignore' }).status });
    console.error(back ? 'the node that was on before is on again, as it was' : `the node that was on before could not be started again. ${typed()} join --always-on tries once more`);
  };
  const stopped = () => process.exit(130);
  process.once('exit', undo);
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, stopped);
  moving = { from, kept, settled: () => { process.off('exit', undo); for (const s of ['SIGINT', 'SIGTERM'] as const) process.off(s, stopped); } };
}

/** `orrery join --always-on`: the node that was just set up here is stopped, and the computer starts it and keeps it on. */
async function handOver(node: ProviderNode, cfg: ProviderConfig, config: string) {
  const script = process.argv[1], windows = process.platform === 'win32' ? { node: process.execPath, npx: npxProgram(process.execPath, process.env.npm_execpath) } : undefined;
  const bin = windows ? dirname(windows.node) : nodeFolder(process.execPath, process.env.PATH ?? '');
  const { env, missing } = serviceEnv({ bin, env: process.env, named: [cfg.upstream.apiKeyEnv, cfg.enclaved?.apiKeyEnv, cfg.nodeKeyEnv, cfg.notify?.urlEnv], windows: !!windows });
  await node.drain();
  void node.close();
  await alwaysOn({ command: serviceCommand({ bin, script, version: PACKAGE_VERSION, config, hasNpx: existsSync(join(bin, 'npx')), windows }), env, log: nodeLog() }, onComputer());
  // It is on when it answers here, not when the computer said it would start it.
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await nodeAnswers(config);
  }
  if (!up) throw new Error(`the computer took the node, but it has not answered on port ${cfg.listen} after a minute. What it says is in ${nodeLog()}.${moving ? '' : ` To turn it off: ${typed()} join --always-on off`}`);
  moving?.settled();
  console.log(onLines({ manager: managerOf(process.platform)!, typed: typed(), config, log: nodeLog(), missing, user: userInfo().username, kept: moving?.kept, from: moving?.from, to: PACKAGE_VERSION }).join('\n'));
  process.exit(0);
}

/** The node the computer keeps on, if it does, and whether it is the one this command is about. Then the command gets
 * what that node was started with, from whatever terminal it is typed in. */
function keptNode() {
  const manager = managerOf(process.platform), file = manager ? serviceFile(manager) : '', on = !!manager && existsSync(file);
  const was = on && !process.env[BY_COMPUTER] ? readService(manager!, readFileSync(file, 'utf8')) : null, wasAt = was && configOf(was.command);
  const same = !!wasAt && (has('config') ? resolvePath(expand(flag('config')!)) === resolvePath(wasAt) : !process.env.ORRERY_HOME || process.env.ORRERY_HOME === was!.env.ORRERY_HOME);
  return { manager, file, on, was, wasAt, same, kept: same ? bringAlong(process.env, was!.env) : [] };
}

async function joinNetwork() {
  if (has('paid-by')) payerAt(flag('paid-by'));
  const { manager, file, on, was, wasAt, same, kept } = keptNode();
  const config = flag('config', same ? wasAt! : home('provider.json'))!, at = resolvePath(expand(config));
  // --carry is kept in the settings, so the node still lends its address when something else starts it.
  const i = argv.indexOf('--carry'), lend = i < 0 ? null : argv[i + 1] !== 'off';
  if (i >= 0) argv.splice(i, lend ? 1 : 2);
  const changed = lend !== null && existsSync(at) && keepLending(at, lend);
  if (process.env[BY_COMPUTER]) {
    if (manager === 'tasks') whenTurnedOff(file, process.env[BY_COMPUTER], () => turnedOff());
    trimLog(nodeLog());
    setInterval(() => trimLog(nodeLog()), 3_600_000).unref();
  } else if (flag('always-on') === 'off') {
    const wasOn = await alwaysOff(onComputer());
    if (wasOn) await gone(wasAt ?? at);
    return console.log(wasOn ? `always on is off: the node is stopped, and no longer starts with this computer. ${typed()} join starts it here` : 'it was not on: nothing to turn off');
  } else if (has('always-on') && !manager) throw new Error('--always-on hands the node to launchd on a Mac, systemd on Linux or Task Scheduler on Windows, and this system has none of them. Keep the terminal open, or use the program manager you have');
  // Turned on again, for a newer release or other settings: the one that runs now makes room first.
  else if ((has('always-on') || changed) && on) {
    if (!has('always-on')) argv.push('--always-on');
    await makeRoom(file, was && releaseOf(was.command), kept, wasAt ?? at);
  }
  else if (on && (await nodeAnswers(at))) {
    const runs = was && releaseOf(was.command);
    return console.log(alreadyOn(typed(), nodeLog(), runs && PACKAGE_VERSION && newer(runs, PACKAGE_VERSION) ? { runs, here: PACKAGE_VERSION } : undefined));
  }
  joining = true;
  if (!existsSync(at)) {
    const way = joinWay({ publicUrl: flag('public-url'), through: flag('through') });
    if (lend) {
      const no = lendProblem(way);
      if (no) throw new Error(no);
    }
    const walletPath = resolvePath(expand(flag('wallet', process.env.ORRERY_WALLET ?? home('wallet.json'))!));
    // The model server first, then a way in: with either missing, nothing is made.
    // An address that was typed and does not answer is a mistake to say at once; a computer without one is waited for.
    if (flag('upstream')) await findUpstream(flag('upstream'));
    else {
      const asks = has('yes') || (!!process.stdin.isTTY && !!process.stdout.isTTY);
      await modelServer(() => findUpstream(undefined), { memoryBytes: totalmem(), freeBytes: diskFree(), start: ollamaStart({ os: process.platform, env: process.env }), say: (l) => console.log(folded(l)), brief: inWindow(), everyMs: privateAddress(rpc()) ? 300 : undefined, ...(asks ? { pull: firstPull } : {}) });
    }
    if (!way.publicUrl && !way.through) {
      way.through = await findCarrier();
      carrierFound = true;
    }
    if (!existsSync(walletPath)) {
      newWallet(walletPath);
      sayOr(`made this node\u2019s wallet: ${walletPath}, readable only by you. What the node earns is paid to it, so back it up: there is no other copy`,
        ['wallet', `${tilde(walletPath)}, paid what the node earns. Back it up`]);
    }
    const wallet = loadKeypair(walletPath).publicKey.toBase58();
    let name = flag('name');
    if (!name && process.stdin.isTTY && process.stdout.isTTY) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      name = await rl.question(`name it (shown to everyone; Enter for "${joinName(undefined, wallet)}"): `).finally(() => rl.close());
    }
    argv.splice(0, 1, 'provider', 'init');
    if (has('config')) argv.splice(argv.indexOf('--config'), 2);
    if (has('name')) argv.splice(argv.indexOf('--name'), 2);
    if (!has('offline')) argv.push('--offline');
    setFlag('name', joinName(name, wallet));
    // Written with ~, so the folder can move to a computer where the home folder has another name.
    setFlag('wallet', tilde(walletPath));
    if (way.publicUrl) setFlag('public-url', way.publicUrl);
    if (way.through) setFlag('through', way.through);
    mkdirSync(dirname(at), { recursive: true });
    argv.push('--out', at);
    await main();
    if (lend) keepLending(at, true);
    argv.splice(0, 2, 'provider', 'start');
  } else {
    sayOr(`this computer is set up as a node already: ${at}`, null);
    if (has('pictures')) {
      const where = flag('pictures'), cfg = JSON.parse(readFileSync(at, 'utf8')) as ProviderConfig, found = await findUpstream(cfg.upstream.baseUrl);
      await addPictures(cfg, found, { at: where && !where.startsWith('--') ? where : undefined, pull: found.name === 'Ollama' });
      writeFileSync(at, `${JSON.stringify(cfg, null, 2)}\n`);
      console.log(folded(picturesAdded(cfg)));
    }
    argv.splice(0, 1, 'provider', 'start');
    if (has('config')) argv.splice(argv.indexOf('--config'), 2);
  }
  argv.push('--config', at);
  return provider('start');
}

/** The free space where Ollama keeps its models, the home folder unless OLLAMA_MODELS names another; null when it cannot be
 * read. */
function diskFree(): number | null {
  try {
    const at = process.env.OLLAMA_MODELS, d = statfsSync(at && existsSync(at) ? at : homedir());
    return d.bavail * d.bsize;
  } catch {
    return null;
  }
}

/** An Ollama with no model in it: asks once, and has it download one that fits this computer. False when there is still
 * none, and the person is told how to get one. */
async function firstPull(baseUrl: string): Promise<boolean> {
  // This computer's memory and disk say nothing about an Ollama on another one.
  const fit = ownComputer(baseUrl) ? modelThatFits(totalmem(), diskFree()) : null;
  if (!fit) return false;
  let [model, gb]: [string | null, number] = fit;
  console.log(folded(pullOffer({ memoryBytes: totalmem(), model: model!, gb })));
  if (!has('yes')) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      for (let typed: string | undefined; typed === undefined; ) {
        typed = await rl.question(PULL_QUESTION);
        try {
          model = pullAnswer(typed, fit[0]);
        } catch (e) {
          console.log((e as Error).message);
          typed = undefined;
        }
      }
    } finally {
      rl.close();
    }
  }
  if (!model) return false;
  const shown = pullShown(model, { tty: !!process.stdout.isTTY, write: (s) => void process.stdout.write(s) });
  try {
    await pullModel(baseUrl, model, { onProgress: shown.on });
    shown.end(true);
    return true;
  } catch (e) {
    shown.end();
    console.log(`${model} was not downloaded: ${(e as Error).message}`);
    return false;
  }
}

/** Turns lending on or off in the settings of a node that is set up; whether that changed them. */
function keepLending(at: string, on: boolean): boolean {
  const cfg = JSON.parse(readFileSync(at, 'utf8')) as Lending, no = on ? lendProblem(cfg) : null;
  if (no) throw new Error(no);
  if (!!cfg.carry === on) return false;
  writeFileSync(at, `${JSON.stringify(lendSettings(cfg, on), null, 2)}\n`);
  if (!on) console.log('this node no longer lends its address. The nodes that were reached through it need another way in');
  return true;
}

/** A node to be reached through, from the list on Solana: every one with an address of its own is asked whether it
 * carries others, and the nearest with room is taken. */
async function findCarrier(): Promise<string> {
  const { best, asked } = await askCarriers(rpc());
  if (!best) throw new Error(NO_CARRIER);
  sayOr(carrierLine(best, asked), ['way in', `${best.name}, ${best.ms} ms away. It carries sealed bytes it cannot read`]);
  return best.url;
}

/** The nearest listed node that takes one more, `not` left out, and how many were asked. */
async function askCarriers(rpcUrl: string, not?: string): Promise<{ best: CarrierSeen | null; asked: number }> {
  const registry = new Registry(rpcConnection(rpcUrl), { allowDev: false, measurements: [] });
  await registry.refresh();
  const asked = registry.usable().filter((e) => mayCarry(e.account.endpoint) && e.account.endpoint.replace(/\/$/, '') !== not);
  const seen = await Promise.all(asked.map(async (e): Promise<CarrierSeen | null> => {
    const url = e.account.endpoint.replace(/\/$/, ''), t0 = performance.now();
    const j = (await fetchNode(`${url}${DOOR_PATH}`, { timeoutMs: 5_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { room?: unknown } | null;
    return Number.isInteger(j?.room) ? { name: e.manifest?.name ?? e.address, url, ms: Math.round(performance.now() - t0), room: j!.room as number } : null;
  }));
  return { best: pickCarrier(seen), asked: asked.length };
}

/** Keeps a node that is reached through another on the network when that one stays away (move.ts). Null for a node with
 * an address of its own, and where the wallet that signs its listing is not on this computer. */
function joinMover(node: ProviderNode, cfg: ProviderConfig): Mover | null {
  const at = expand(flag('wallet', cfg.wallet ?? home('wallet.json'))!);
  if (!cfg.through || !existsSync(at)) return null;
  const w = loadKeypair(at), config = expand(flag('config')!);
  return new Mover({
    reached: () => node.reachedThrough(),
    host: () => new URL(cfg.through!).host,
    find: async () => (await askCarriers(node.conn.rpcEndpoint, cfg.through)).best,
    moveTo: (url) => node.moveThrough(url),
    save: (url) => writeFileSync(config, `${JSON.stringify({ ...(JSON.parse(readFileSync(config, 'utf8')) as object), through: url }, null, 2)}\n`),
    // The node's own key pays the fee when it can: the wallet holds little more than the least Solana lets it hold.
    list: async () => {
      const tx = new Transaction().add(node.updateInstruction(w.publicKey)), pays = (await node.conn.getBalance(node.node.publicKey)) >= 1_000_000;
      if (pays) tx.feePayer = node.node.publicKey;
      return sendOne(node.conn, tx, pays ? [node.node, w] : [w]);
    },
    log: (l) => console.log(l), fixed: cfg.throughFixed,
  }, privateAddress(node.conn.rpcEndpoint) ? 250 : LOOK_MS).start();
}

/** The part of `orrery join` that needs money: once the node is up and can be reached, its wallet is watched until it
 * can pay for the listing, and the node is listed. */
async function joinList(node: ProviderNode, cfg: ProviderConfig, act: 'list' | 'update' | 'none', config: string, awake: boolean): Promise<string | undefined> {
  const listing = node.pda.toBase58(), rpcUrl = node.conn.rpcEndpoint;
  const stay = { page: !privateAddress(rpcUrl), typed: typed(), wallet: cfg.wallet && existsSync(expand(cfg.wallet)) ? cfg.wallet : undefined, lend: !process.env[BY_COMPUTER] && couldLend(cfg, privateAddress(rpcUrl)), stay: !!managerOf(process.platform) && !process.env[BY_COMPUTER] && !has('always-on'), open: !managerOf(process.platform) };
  // Nobody is asked for money for a node nothing can reach. The node says why in its log, and keeps trying.
  while (!node.reachedThrough()) await new Promise((r) => setTimeout(r, 500));
  const site = consoleUrl(cfg.listen, node.consoleKey());
  // The sentences for a log, or the rows for a window. How the node gets its first question comes last there: the ready line says it.
  const joined = (o: { tx?: string; ask?: string; paidBy?: { site: string; left: number } } = {}): string | undefined => {
    if (!inWindow()) console.log([...(o.paidBy ? [paidForLine(o.paidBy.site, o.paidBy.left)] : []), ...joinedLines({ listing, tx: o.tx, config, ...stay, ask: o.ask })].join('\n'));
    else console.log(`\n${joinedRows({ models: cfg.models, listing, console: site, settings: config, awake, ...stay, ...o }, columns(), inkOf(process.env))}\n\nChecking that the model answers and that routers can reach it and pay it`);
    return o.ask;
  };
  if (act === 'none') return joined();
  const w = loadKeypair(expand(flag('wallet', cfg.wallet ?? home('wallet.json'))!));
  const wallet = w.publicKey.toBase58(), fund = act === 'list' ? fundKeyLamports(undefined) : 0;
  // A listing brought up to date costs one fee, and the node's own key pays it when it can.
  const keyPays = act === 'update' && (await node.conn.getBalance(node.node.publicKey)) >= 1_000_000;
  const keep = await node.conn.getMinimumBalanceForRentExemption(0);
  const need = keyPays ? 0 : joinNeed({ rent: act === 'list' ? await node.conn.getMinimumBalanceForRentExemption(LISTING_BYTES) : 0, fund, keep });
  let have = await node.conn.getBalance(w.publicKey);
  const alone = privateAddress(rpcUrl);
  if (act === 'list' && have < need && has('paid-by')) {
    const at = payerAt(flag('paid-by'));
    // A public site pays on Solana, not on a chain of this computer's own.
    const paid = alone && !privateAddress(at.href) ? { no: `${at.host} is not asked: the RPC this node uses is on this computer or its own network.` } : await askToPay({
      at, wallet: w, ask: (url, init) => fetchNode(url, { ...init, timeoutMs: 90_000 }),
      build: async (offer) => paidListing({
        payer: new PublicKey(offer.payer), wallet: w.publicKey, nodeKey: node.node.publicKey, endpoint: cfg.publicUrl, manifestHash: node.manifestHash, mint: node.mint,
        rent: offer.rent, fees: offer.fees, blockhash: (await node.conn.getLatestBlockhash('confirmed')).blockhash,
      }),
    });
    if ('tx' in paid) return joined({ paidBy: { site: at.host, left: paid.left }, tx: paid.tx, ask: paid.next ?? node.askFirst() ?? undefined });
    // A listing that went out and was not heard of again is on Solana all the same.
    if (await node.conn.getAccountInfo(node.pda).catch(() => null)) return joined({ ask: node.askFirst() ?? undefined });
    console.log(paid.no);
  }
  if (act === 'list' && have < need && !has('paid-by') && !alone) console.log('A site can pay for the listing instead: orrerynode.com/run says whether one does now, and --paid-by names it');
  if (have < need) {
    console.log(joinAsk({ wallet, need, have, fund, keep, qr: process.stdout.isTTY || has('qr') ? qrText(payAddress(wallet, need - have)) : undefined }));
    while (have < need) {
      await new Promise((r) => setTimeout(r, privateAddress(rpcUrl) ? 500 : 10_000));
      const now = await node.conn.getBalance(w.publicKey).catch(() => have);
      if (now > have) console.log(joinShort(now, need));
      have = now;
    }
  }
  const tx = new Transaction().add(act === 'list' ? node.registerInstruction(w.publicKey) : node.updateInstruction(w.publicKey));
  if (fund) tx.add(SystemProgram.transfer({ fromPubkey: w.publicKey, toPubkey: node.node.publicKey, lamports: fund }));
  if (keyPays) tx.feePayer = node.node.publicKey;
  const sig = await sendOne(node.conn, tx, keyPays ? [node.node, w] : [w]);
  return joined({ tx: sig, ask: (act === 'list' && node.askFirst()) || undefined });
}

/** Everything said at this terminal names commands the way this person types them (suggest.ts). */
function sayAsTyped() {
  const as = typed();
  if (as === CLI || !saysCommands(argv)) return;
  for (const to of ['log', 'error'] as const) {
    const say = console[to].bind(console);
    console[to] = (...said: unknown[]) => say(...said.map((x) => (typeof x === 'string' ? asTyped(x, as) : x)));
  }
}

async function main() {
  const [cmd, sub] = argv;
  // After `--` the arguments are the client's (orrery run claude -- --help asks Claude Code, not this CLI).
  const ownArgs = argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv;
  if (!cmd || cmd === 'help' || ownArgs.includes('--help') || ownArgs.includes('-h')) {
    const about = (cmd === 'help' ? ownArgs.slice(1) : ownArgs).filter((a) => !a.startsWith('-'));
    return console.log(helpFor(HELP, CLI, about, Math.min(process.stdout.columns ?? 100, 110)) ?? HELP);
  }
  // A key names its site, so --key is enough to ask there.
  if (['ask', 'router', 'mcp', 'draw'].includes(cmd) && has('key') && !has('paid-by')) argv.push('--paid-by', siteOf(keyTyped()!));
  // The release this command is, one line, for a script or a bug report: what `npm install -g` put here.
  if (cmd === '--version' || cmd === '-v' || cmd === 'version') return console.log(`orrery-node ${PACKAGE_VERSION ?? 'unknown'}`);
  // The root of the files a model is served from: hashed on this computer, nothing read from the network.
  if (cmd === 'provider' && sub === 'weights') {
    const at = argv[2];
    if (!at || at.startsWith('--')) throw new Error(`${CLI} provider weights <folder>: the folder the model is served from, such as a Hugging Face snapshot, or its one weights file`);
    const asked = flag('root');
    if (asked !== undefined && !/^[0-9a-f]{64}$/.test(asked)) throw new Error('--root is a root as orrery provider weights prints it, 64 lowercase hex digits');
    const files = await weightsFiles(expand(at));
    const root = weightsRoot(files);
    const snap = snapshotWeights(expand(at), root);
    if (has('json')) console.log(JSON.stringify({ root, bytes: files.reduce((a, f) => a + f.size, 0), files, ...(snap ? { weights: snap.weights } : {}), ...(asked ? { matches: asked === root } : {}) }, null, 2));
    else console.log(weightsRootText(at, files, root, asked, snap));
    if (asked && asked !== root) process.exitCode = 1;
    return;
  }
  // --proxy (or ORRERY_PROXY) sends every request this command makes to a node or to the RPC through that proxy,
  // never around it.
  const proxyAt = ownArgs.indexOf('--proxy');
  const proxyText = proxyAt >= 0 ? ownArgs[proxyAt + 1] : process.env.ORRERY_PROXY;
  // A privacy flag that was typed without its address must stop here, not run without a proxy.
  if (proxyAt >= 0 && (!proxyText || proxyText.startsWith('--'))) throw new Error('--proxy needs an address, e.g. --proxy http://127.0.0.1:8118 or --proxy socks5://127.0.0.1:9050');
  // --tor is --proxy to the Tor on this computer: one or the other, never both.
  const tor = torProxy(ownArgs);
  if (tor && proxyAt >= 0) throw new Error('--tor already sends everything through the Tor on this computer; give --tor or --proxy, not both');
  if (tor) setNodeProxy(tor);
  else if (proxyText) setNodeProxy(parseProxy(proxyText));
  if (cmd === 'join') return joinNetwork();
  if (cmd === 'provider' && sub === 'init') {
    const out = flag('out', 'provider.json')!;
    if (existsSync(out) && !has('force')) throw new Error(`${out} exists; pass --force to replace it`);
    // A webhook for payout notices, checked before anything is written: an address, or the variable that holds one.
    const notify = flag('notify') ? { url: notifyUrl({ url: flag('notify') })! } : flag('notify-env') ? { urlEnv: flag('notify-env')! } : undefined;
    const foundListed = await findUpstream(flag('upstream'));
    // What the server says about each model beyond /models (Ollama's loaded context and Modelfile num_ctx, llama.cpp's
    // n_ctx), so the listing is the context the server really reads, not a default.
    const servedNow = await servedByServer(foundListed.name, foundListed.baseUrl, foundListed.models);
    const found = Object.keys(servedNow.contexts).length ? { ...foundListed, contexts: { ...servedNow.contexts, ...(foundListed.contexts ?? {}) } } : foundListed;
    // The wallet the draft names is one the operator has, or the place `orrery wallet new` will put one.
    const homeWallet = home('wallet.json');
    // --slots and --holder-slots are checked as the node will read them, before anything is written.
    const initSlots = flag('slots') === undefined ? undefined : checkSlots(Number(flag('slots')));
    const initHolderSlots = flag('holder-slots') === undefined ? undefined : checkHolderSlots(Number(flag('holder-slots')), initSlots, !has('no-holder-prices'));
    // So are --holders-first (whole hours from now) and --keep-place (whole seconds): what was typed, a number when it is one.
    const typed = (name: string): unknown => { const t = flag(name); return t !== undefined && t.trim() !== '' && Number.isFinite(Number(t)) ? Number(t) : t ?? null; };
    const initHoldersHours = has('holders-first') ? typed('holders-first') : undefined;
    const initHoldersFirst = initHoldersHours === undefined ? undefined : checkHoldersFirstUntil(holdersFirstUntilIn(initHoldersHours), !has('no-holder-prices'));
    const initKeepPlace = has('keep-place') ? checkKeepPlaceSecs(typed('keep-place'), initSlots, !has('no-holder-prices')) : undefined;
    // And --holders-only: models the server serves, by its name for them or their id on the network.
    const initHoldersOnly = has('holders-only') ? holdersOnlyModels(flag('holders-only'), found, !has('no-holder-prices')) : undefined;
    const through = flag('through') === undefined ? undefined : carrierUrl(flag('through')!);
    const cfg: ReturnType<typeof draftConfig> & Pick<ProviderConfig, 'pictures'> = draftConfig(found, { listen: Number(flag('port')) || undefined, settleMint: mint().toBase58(), keepAwake: !has('no-keep-awake'), keepLoaded: !has('no-keep-loaded'), name: flag('name'), publicUrl: flag('public-url'), through, throughFixed: !carrierFound, rpcUrl: flag('rpc', process.env.ORRERY_RPC_URL), wallet: draftWallet({ asked: flag('wallet'), home: homeWallet, homeExists: existsSync(homeWallet), solanaExists: existsSync(expand(SOLANA_WALLET)) }), notify, holderPrices: !has('no-holder-prices'), slots: initSlots, holderSlots: initHolderSlots, holdersFirstUntil: initHoldersFirst, keepPlaceSecs: initKeepPlace, holdersOnly: initHoldersOnly, paymentInsideOnly: has('payment-inside-only') });
    // A program that draws on this computer too, when its owner said so: each of its requests is read by a chat model first.
    const where = flag('pictures'), at = where && !where.startsWith('--') ? where : undefined;
    const draws = has('pictures') ? await addPictures(cfg, found, { at, pull: found.name === 'Ollama' }) : await findPictureApp();
    writeFileSync(out, `${JSON.stringify(cfg, null, 2)}\n`);
    if (!inWindow()) console.log(`found ${found.name} at ${found.baseUrl} with ${found.models.length} model${found.models.length === 1 ? '' : 's'}: ${found.models.slice(0, 6).join(', ')}${found.models.length > 6 ? ', …' : ''}`);
    const emb = found.models.filter(isEmbeddingModel);
    if (emb.length) console.log(`${emb.join(', ')} ${emb.length === 1 ? 'is an embedding model' : 'are embedding models'}: listed for /v1/embeddings, priced on input tokens only ($0.02 per million to start)`);
    const rer = found.models.filter(isRerankModel);
    if (rer.length) console.log(`${rer.join(', ')} ${rer.length === 1 ? 'is a reranker' : 'are rerankers'}: listed for /v1/rerank, priced on input tokens only ($0.02 per million to start); your model server answers /rerank`);
    if (cfg.pictures) console.log(picturesAdded(cfg));
    else if (draws && readerAmong(found.models) && painterOffers(draws, '').length) console.log(`${APP_NAME[draws.app]} is running on this computer as well. With --pictures it draws for the network too, paid by the picture`);
    const painters = found.models.filter(isImageModel);
    if (painters.length) console.log(`${painters.join(', ')} ${painters.length === 1 ? 'is an image model' : 'are image models'}: listed for /v1/images/generations, each image billed as 1,000 output tokens ($0.003 an image to start); your model server answers /images/generations`);
    const voices = found.models.filter(isSpeechModel);
    if (voices.length) console.log(`${voices.join(', ')} ${voices.length === 1 ? 'is a speech model' : 'are speech models'}: listed for /v1/audio/speech, billed on the text at one input token per 4 characters ($2 per million tokens to start); your model server answers /audio/speech`);
    const servedSaid = servedInitNote(found.name, servedNow);
    if (servedSaid) console.log(servedSaid);
    if (found.name === 'Ollama' && found.models.some((m) => !isEmbeddingModel(m) && servedNow.contexts[m] === undefined) && !inWindow()) console.log(OLLAMA_NOTE);
    const spilled = offGpuNote(servedNow);
    if (spilled) console.log(spilled);
    const noTools = noToolsSentence(servedNow.noTools);
    if (noTools) console.log(noTools);
    if (CACHE_REPORTING[found.name]) console.log(`each model also has a cached-input price (a quarter of input) for prompt-cache hits; start ${found.name} with ${CACHE_REPORTING[found.name]} so it reports them`);
    // Where the draft prices would stand against what is already listed, so the first edit is an informed one.
    if (!has('offline')) {
      const registry = new Registry(rpcConnection(rpc()), { allowDev: false, measurements: [] });
      const listed = await registry.refresh().then(() => registry.usable()).catch(() => null);
      if (listed) console.log(`\n${renderCompare(cfg.name, compare(cfg.models.map((m) => ({ id: m.id, price: m.price, kind: m.kind })), listed, null))}\n`);
    }
    // Holder prices are written in unless the operator left them out; say what they are and how to drop them.
    if (cfg.holder && !joining) console.log(`${holderTiersNote(cfg.holder.tiers)} (the seed node's two, with a smaller one below them; --no-holder-prices leaves them out, or edit "holder" in ${out})`);
    if (cfg.slots) console.log(slotsNote(cfg.slots, cfg.holderSlots));
    if (initKeepPlace) console.log(keepPlaceNote(initKeepPlace));
    if (initHoldersFirst) console.log(holdersFirstNote(initHoldersFirst, initHoldersHours as number, out));
    if (initHoldersOnly) console.log(holdersOnlyInitNote(initHoldersOnly, out));
    if (cfg.paymentInsideOnly) console.log(paymentInsideOnlyInitNote(out));
    if (notify) console.log(`payout notices: each payout's arrival, and the day's books just after midnight UTC, go to ${notify.url ? new URL(notify.url).host : `the webhook in ${notify.urlEnv}`}; ${CLI} provider check sends a test one`);
    if (joining) return inWindow() ? undefined : console.log(`wrote ${out}: your prices are in it, $0.50 in and $1.00 out per million tokens for a chat model to start with`);
    console.log(`wrote ${out}. Next:\n${nextSteps(out, CLI, { publicUrl: cfg.publicUrl, through, localCluster: privateAddress(cfg.rpcUrl) })}`);
    const walletFile = expand(cfg.wallet);
    const listedUnder = existsSync(walletFile) ? (() => { try { return loadKeypair(walletFile).publicKey.toBase58(); } catch { return undefined; } })() : undefined;
    console.log(walletNote({ wallet: cfg.wallet, exists: existsSync(walletFile), isHome: cfg.wallet === homeWallet, out, address: listedUnder }, CLI));
    return;
  }
  if (cmd === 'connect') {
    if (!sub || !(CLIENTS as readonly string[]).includes(sub)) throw new Error(`usage: ${CLI} connect <${CLIENTS.join('|')}> [--model <id>] [--agent <name>] [--private] [--write]`);
    const priv = has('private');
    const agent = flag('agent') || null;
    if (agent && !AgentBook.valid(agent)) throw new Error('--agent takes a name of letters, digits and ._:- up to 64 characters, e.g. --agent coder');
    const routerUrl = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!;
    // The settings are only worth printing if the router they point at will serve them: is one answering, and does
    // it list the model? With no --model, a model it does list is named.
    const listed = await routerModels(routerUrl);
    const picked = flag('model') ?? (listed ? (priv ? pickModel(listed, { private: true }) : undefined) ?? pickModel(listed) : undefined) ?? USUAL_MODEL;
    const model = priv ? privateModel(picked) : picked;
    const note = routerNote({ client: sub as Client, router: routerUrl, models: listed, model, asked: !!flag('model'), hasWallet: !!walletFlag() });
    const profilePath = `${expand(process.env.CODEX_HOME ?? '~/.codex')}/orrery.config.toml`;
    if (!has('write')) return console.log(instructions(sub as Client, routerUrl, model, profilePath, agent) + (note ? `\n${note}` : ''));
    if (sub !== 'codex') throw new Error('--write is for codex; for the others, use what it prints');
    if (existsSync(profilePath) && !has('force')) throw new Error(`${profilePath} exists; pass --force to replace it`);
    mkdirSync(dirname(profilePath), { recursive: true });
    const ctx = await contextFromRouter(routerUrl, model.replace(/:private$/i, ''));
    writeFileSync(profilePath, codexProfile(routerUrl, model, ctx, agent));
    return console.log(`wrote ${profilePath}${ctx ? ` (context window ${ctx}, from your router)` : ''}\nrun: codex --profile orrery${note ? `\n${note}` : ''}`);
  }
  if (cmd === 'run') {
    // orrery run claude [--private] [--budget <usd>] [--task <name>] [--model <id>] [--router <url>] [--no-keep-place] [-- <the client's own arguments>]
    // orrery run [--private] [--budget <usd>] [--task <name>] [--router <url>] -- <any command and its arguments>
    const cut = argv.indexOf('--');
    const mine = cut >= 0 ? argv.slice(0, cut) : argv;
    const rest = cut >= 0 ? argv.slice(cut + 1) : [];
    const own = (name: string, fallback?: string) => { const i = mine.indexOf(`--${name}`); return i >= 0 ? mine[i + 1] : fallback; };
    const client = mine[1] && !mine[1].startsWith('--') ? mine[1] : null;
    if ((client && !(RUNNABLE as readonly string[]).includes(client)) || (!client && !rest.length)) throw new Error(`usage: ${CLI} run <${RUNNABLE.join('|')}> [--private] [--budget <usd>] [--task <name>] [--model <id>] [--router <url>] [--no-keep-place] [-- <its own arguments>]\n       ${CLI} run [--private] [--budget <usd>] [--task <name>] [--router <url>] -- <any command>`);
    const routerUrl = own('router', process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`)!;
    const models = await routerModels(routerUrl);
    if (!models) throw new Error(`no router answers at ${routerUrl}; start one first: ${startRouter(!!walletFlag())}`);
    // --private: every request of the session goes sealed to an enclave the router verified, or is refused; a session
    // that could not be (its model has no such node, or no model has one) is refused before the tool starts.
    const priv = mine.includes('--private');
    const model = own('model') ?? (client ? pickModel(models, { private: priv }) : undefined);
    const refused = priv ? privateRefusal(models, client ? model ?? '' : undefined) : null;
    if (refused) throw new Error(refused);
    if (client && !model) throw new Error(`the router lists no model yet; see ${CLI} models`);
    // A job needs a budget from its first request, so one is always set: a dollar unless you say otherwise.
    const budget = own('budget') ?? '1';
    if (!(Number(budget) > 0)) throw new Error('--budget is a dollar amount such as 0.25');
    const task = own('task') ?? taskName(client ?? (rest[0].split('/').pop() || 'job'), process.cwd());
    if (!/^[A-Za-z0-9._:\-]{1,64}$/.test(task)) throw new Error('--task: letters, digits, . _ : - (at most 64)');
    const p = client
      ? plan(client as Runnable, { router: routerUrl, task, budget, model: model!, args: rest, env: process.env, keepPlace: !mine.includes('--no-keep-place'), private: priv })
      : planCommand({ router: routerUrl, task, budget, command: rest[0], args: rest.slice(1), env: process.env, private: priv });
    const listed = models.map((m) => m.id).filter(Boolean).slice(0, 4).join(', ');
    console.error(`${CLI} · ${task} · ${client ? model : `models: ${listed || 'none listed'}`} · budget $${budget}${own('budget') ? '' : ' (default; --budget changes it)'}${priv ? ' · private: every request sealed to an enclave this router verified, or refused' : ''} · ${routerUrl}`);
    const code = await new Promise<number>((done) => {
      const child = spawn(p.command, p.args, { stdio: 'inherit', env: p.env });
      // Ctrl-C belongs to the client; this process waits for it to finish and then prints the bill.
      process.on('SIGINT', () => {});
      child.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'ENOENT' ? `${p.command} is not installed, or not on PATH` : e.message); done(127); });
      child.on('exit', (c, sig) => done(c ?? (sig ? 130 : 1)));
    });
    console.error(`\n${renderBill(await readBill(routerUrl, task), task)}`);
    process.exit(code);
  }
  if (cmd === 'ask') return askNetwork();
  if (cmd === 'translate') return translatePaper();
  if (cmd === 'draw') return drawPicture();
  if (cmd === 'batch') return askBatch();
  // 1 says that something needs a second look, so what could not be read at all is 2.
  if (cmd === 'check') return checkAnswer().catch((e: Error) => { process.exitCode = 2; console.error(e.message); });
  if (cmd === 'notes') return notesCommand();
  if (cmd === 'verify') return verifyTalk().catch((e: Error) => { process.exitCode = 2; console.error(e.message); });
  if (cmd === 'dates') return datesAhead().catch((e: Error) => { process.exitCode = 2; console.error(e.message); });
  if (cmd === 'docs') return askDocs();
  if (cmd === 'key') return keys();
  if (cmd === 'desk') return sub === 'invite' ? deskInvite() : runDesk();
  if (cmd === 'agent') {
    // orrery agent "<job>" [--private] [--enclave-image <hex>] [--one-enclave] [--budget <usd>] [--task <name>] [--small <model>] [--big <model>] [--router <url>] [--json]
    const own = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
    const valued = new Set(['--budget', '--task', '--small', '--big', '--router', '--enclave-image']);
    const job = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1] ?? '')).join(' ').trim();
    if (!job) throw new Error(`usage: ${CLI} agent "<job>" [--private] [--enclave-image <hex>] [--one-enclave] [--budget <usd>] [--task <name>] [--small <model>] [--big <model>] [--router <url>] [--json]`);
    // --enclave-image: the job goes only to enclaves that booted one of these images, as a sealed answer's receipt names
    // them; it is private with or without --private.
    const images = argv.flatMap((a, i) => (a === '--enclave-image' ? String(argv[i + 1] ?? '').split(',') : [])).map((h) => h.trim().toLowerCase());
    if (argv.includes('--enclave-image') && (!images.length || images.some((h) => !/^[0-9a-f]{32,96}$/.test(h) || /^0+$/.test(h)))) throw new Error('--enclave-image takes an enclave image in hex, 32 to 96 characters, as a sealed answer\'s receipt names it (x-orrery-enclave-image gives the first 32); give several as a comma list or repeat the flag');
    const routerUrl = own('router') ?? process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`;
    const models = await routerModels(routerUrl);
    if (!models) throw new Error(`no router answers at ${routerUrl}; start one first: ${startRouter(!!walletFlag())}`);
    // --one-enclave: every step goes only to the enclave that answered the plan, by its key; private with or without --private.
    const oneEnclave = has('one-enclave');
    const priv = has('private') || images.length > 0 || oneEnclave;
    const sizes = pickSizes(models as Listed[], { ...(own('small') ? { small: own('small') } : {}), ...(own('big') ? { big: own('big') } : {}) }, { private: priv });
    if (!sizes) throw new Error(priv ? `no chat model on this router has a private node yet; see ${CLI} models` : `the router lists no chat model yet; see ${CLI} models`);
    const privNodes = priv ? privateNodes(models as Listed[], sizes) : null;
    if (privNodes?.refusal) throw new Error(privNodes.refusal);
    // A job needs a budget from its first request, so one is always set: a quarter unless you say otherwise.
    const budget = own('budget') ?? '0.25';
    if (!(Number(budget) > 0)) throw new Error('--budget is a dollar amount such as 0.25');
    const task = own('task') ?? taskName('agent', process.cwd());
    if (!/^[A-Za-z0-9._:\-]{1,64}$/.test(task)) throw new Error('--task: letters, digits, . _ : - (at most 64)');
    const json = has('json');
    const say = (t: string) => { if (!json) process.stderr.write(t); };
    say(`${CLI} agent · ${task}${priv ? ' · private' : ''}${oneEnclave ? ' · one enclave' : ''}${images.length ? ` · pinned to ${[...new Set(images)].map((h) => `${h.slice(0, 8)}…${h.slice(-4)}`).join(', ')}` : ''} · small ${sizes.small} · big ${sizes.big} · budget $${budget}${own('budget') ? '' : ' (default; --budget changes it)'} · ${routerUrl}\n${privNodes ? `${privNodes.line}\n` : ''}`);
    const report = await runAgent({
      router: routerUrl, job, task, budget, models: sizes, private: priv, ...(images.length ? { images } : {}), ...(oneEnclave ? { oneEnclave: true } : {}),
      onEvent: (e) => {
        if (e.kind === 'planned') say(`plan · ${e.plan.receipt?.node ?? e.plan.model} · $${e.plan.receipt?.cost ?? '?'}${oneEnclave && e.plan.receipt?.enclave?.key ? ` · every step held to key ${e.plan.receipt.enclave.key.slice(0, 16)}` : ''}\n${e.steps.map((st) => `  ${st.n}. [${st.size}] ${st.what}`).join('\n')}\n`);
        if (e.kind === 'step') say(`\nstep ${e.done.step!.n}/${e.of} · ${e.done.receipt?.model ?? e.done.model} · ${e.done.receipt?.node ?? 'no receipt'} · $${e.done.receipt?.cost ?? '?'}${e.done.receipt?.enclave ? ` · sealed to ${e.done.receipt.enclave.kind}` : ''}${e.done.receipt?.resumed?.length ? ` · picked up from ${e.done.receipt.resumed[0].from} after ${e.done.receipt.resumed[0].chars} characters` : ''}\n${e.done.text.trim().split('\n').map((l) => `  ${l}`).join('\n')}\n`);
      },
    });
    const bill = await readBill(routerUrl, task);
    if (json) console.log(JSON.stringify({ ...report, ...(privNodes ? { privateNodes: privNodes.counts } : {}), bill }, null, 1));
    else {
      say(`\n${renderReceipts(report)}\n${report.stopped ? `  stopped: ${report.stopped}\n` : ''}\n${renderBill(bill, task)}\n`);
      const last = report.steps[report.steps.length - 1];
      if (last) console.log(`\n${last.text.trim()}`);
    }
    process.exit(report.stopped ? 1 : 0);
  }
  if (cmd === 'bench') {
    if (!sub) throw new Error(`usage: ${CLI} bench <model> [--n 3] [--private] [--router <url>]`);
    const registry = new Registry(rpcConnection(rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
    await registry.refresh();
    const providers = registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === sub));
    if (!providers.length) throw new Error(`no provider on the network lists ${sub}; see ${CLI} models`);
    const benchRouter = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!, benchN = Math.max(1, Math.min(20, Number(flag('n', '3'))));
    if (has('private')) {
      const inEnclave = providers.filter((e) => e.tee?.verified);
      if (!inEnclave.length) throw new Error(`no node serving ${sub} runs in an enclave this machine verified, so there is nothing to seal to; see ${CLI} models`);
      const prows = await benchPrivate({ model: sub, providers: inEnclave, router: benchRouter, n: benchN });
      const way = (w: { asked: number; answered: number; ttftMs: number[]; totalMs: number[]; sealMs: number[]; units: bigint[]; wired: number; error?: string }) => ({ asked: w.asked, answered: w.answered, ...(w.wired ? { toNodeKey: w.wired } : {}), ttftMsMedian: median(w.ttftMs) || null, totalMsMedian: median(w.totalMs) || null, sealMsMedian: w.sealMs.length ? median(w.sealMs) : null, perAnswer: w.units.length ? usd(w.units.reduce((a, b) => a + b, 0n) / BigInt(w.units.length)) : null, error: w.error ?? null });
      if (has('json')) return console.log(JSON.stringify({ model: sub, private: true, providers: prows.map((r) => ({ name: r.name, address: r.address, plain: way(r.plain), sealed: way(r.sealed), sealingAdded: sealCost(r) })) }, null, 2));
      return console.log(renderBenchPrivate(sub, prows));
    }
    const rows = await bench({ model: sub, providers, router: benchRouter, n: benchN });
    if (has('json')) return console.log(JSON.stringify({ model: sub, providers: rows.map((r) => ({ name: r.name, address: r.address, asked: r.asked, answered: r.answered, ttftMsMedian: median(r.ttftMs) || null, totalMsMedian: median(r.totalMs) || null, perAnswer: r.units.length ? usd(r.units.reduce((a, b) => a + b, 0n) / BigInt(r.units.length)) : null, listed: r.price, error: r.error ?? null })) }, null, 2));
    return console.log(renderBench(sub, rows));
  }
  if (cmd === 'holder-check') {
    // The holder check an app on Orrery uses, tried with this wallet against the running router: the wallet signs the
    // app's name and the time, and the router reads its $OREY on chain through the holder cache it already keeps.
    const app = flag('app', 'orrery-cli')!;
    const min = flag('min');
    const minShareBp = min === undefined ? undefined : minShareBpOf(min);
    if (minShareBp === null) throw new Error('--min is the share of the supply to hold, in percent from 0.01 to 100, such as 0.5');
    const path = walletFlag();
    if (!path) throw new Error(`there is no wallet here; ${CLI} wallet new makes one, or pass --wallet <keypair.json>`);
    const routerUrl = flag('router', process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`)!;
    const { holderCheckProof, checkHolder } = await import('./embed.ts');
    const proof = await holderCheckProof(loadKeypair(expand(path)), app);
    const answer = await checkHolder(routerUrl, proof, { minShareBp }).catch((e: Error) => {
      throw e.message.startsWith('the holder check was refused') ? e : new Error(`no router answers at ${routerUrl}; start one first: ${startRouter(!!walletFlag())}`);
    });
    if (has('json')) return console.log(JSON.stringify(answer));
    return console.log(holderCheckText(answer, TICKER));
  }
  if (cmd === 'tasks') {
    // orrery tasks [--private] [--json]: the jobs in this router's book, or only those kept private, read from its file
    // on disk; nothing is asked of the router.
    const all = readTaskBook(home('router', 'tasks.json'));
    const book = has('private') ? all.filter((t) => t.private) : all;
    if (has('json')) return console.log(JSON.stringify(book.map((t) => ({ name: t.name, budget: usd(t.budget), spent: usd(t.spent), left: usd(t.budget > t.spent ? t.budget - t.spent : 0n), answers: t.answers, sealed: t.sealed, ...(t.private ? { private: true, ...(t.privateAt !== undefined ? { privateAt: t.privateAt } : {}) } : {}), ...(t.images?.length ? { images: t.images } : {}) })), null, 2));
    return console.log(tasksReport(all, has('private')).join('\n'));
  }
  if (cmd === 'enclaves') {
    // orrery enclaves --accept <address>: forget the image --trust-first-image holds a node to, on this computer only.
    if (has('accept')) {
      const address = flag('accept');
      if (!address || address.startsWith('--')) throw new Error('--accept takes the address of the node, as orrery enclaves shows it');
      const held = acceptImage(home('router', 'first-images.json'), address);
      if (!held) process.exitCode = 1;
      return console.log(held ? acceptedLine(address, held) : noneHeldLine(address));
    }
    // orrery enclaves [--router <url>] [--json]: every node on the running router's map that claims an enclave, as that
    // router's own check of its hardware report last came out. Asked of the router; nothing is read from the chain.
    const at = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
    const draw = async (): Promise<boolean> => {
      const r = await fetchWithTimeout(`${at}/orrery/enclaves`, { timeoutMs: 2_000 }).catch(() => null);
      if (!r) {
        console.log(enclavesNoRouterLine(at, startRouter(!!walletFlag())));
        return false;
      }
      if (!r.ok) {
        console.log(enclavesOldRouterLine(at));
        return false;
      }
      const served = await r.json().catch(() => null);
      console.log(has('json') ? JSON.stringify(served, null, 2) : enclavesReport(served).join('\n'));
      return true;
    };
    if (!has('watch')) {
      if (!(await draw())) process.exitCode = 1;
      return;
    }
    // --watch: the router's own check drawn again every few seconds until Ctrl-C, like orrery lan --watch, so a node
    // refused, the seconds until a refused node is checked again and a claim on chain running out show as they happen.
    // Each frame asks the router only, as one orrery enclaves does.
    const every = watchEvery(flag('every'));
    for (;;) {
      if (process.stdout.isTTY) process.stdout.write('\x1b[2J\x1b[H');
      console.log(watchHead(every));
      await draw();
      await new Promise((done) => setTimeout(done, every * 1000));
    }
  }
  if (cmd === 'bill') return bill();
  if (cmd === 'sealed') {
    // orrery sealed [--task <name>] [--since 30d] [--json | --csv]: every private answer this router paid for, or one job's, and what it had verified.
    const since = flag('since', '30d')!;
    const task = has('task') ? flag('task') ?? '' : undefined;
    if (task !== undefined && !/^[A-Za-z0-9._:\-]{1,64}$/.test(task)) {
      process.exitCode = 1;
      return console.log('--task: the name the job was sent with, letters, digits, . _ : - (at most 64)');
    }
    const kept = readTrips(home('router', 'trips.jsonl')).filter((t) => task === undefined || t.task === task);
    const rows = sealedTrips(kept, windowMs(since));
    if (has('verify')) {
      // --verify: every hardware report these answers were sealed under, checked again from the file the router kept, as
      // orrery enclave verify --kept checks one; the chip makers' revocation lists and Intel's TCB list are read too,
      // unless --offline. Exits 1 when any answer rests on a report that does not check out.
      const dir = home('router', 'reports');
      const files = new Map<string, KeptReport | 'unreadable' | null>();
      for (const sha of new Set(rows.map((t) => t.enclave?.report).filter(isReportSha))) {
        const path = join(dir, `${sha}.json`);
        files.set(sha, existsSync(path) ? parseKept(readFileSync(path, 'utf8')) ?? 'unreadable' : null);
      }
      const isDev = (k: KeptReport) => { try { return JSON.parse(Buffer.from(k.report, 'base64').toString('utf8')).dev === true; } catch { return false; } };
      const hw = [...files.values()].filter((k): k is KeptReport => !!k && k !== 'unreadable' && (k.kind === 'AMD SEV-SNP' || k.kind === 'Intel TDX') && !isDev(k));
      const crls = new Map<string, Buffer[] | undefined>(), tcbs = new Map<string, Awaited<ReturnType<typeof fetchTcbInfo>>>();
      const fmspcOf = (k: KeptReport) => tdxFmspc(Buffer.from(k.report, 'base64')) ?? '';
      if (!has('offline')) {
        for (const kind of new Set(hw.map((k) => k.kind))) crls.set(kind, await fetchCrls(kind === 'AMD SEV-SNP' ? 'amd' : 'intel', home('crl')).catch(() => undefined));
        for (const f of new Set(hw.filter((k) => k.kind === 'Intel TDX').map(fmspcOf))) tcbs.set(f, await fetchTcbInfo(f, home('tcb')).catch(() => null));
      }
      const audit = auditSealed(rows, (sha) => files.get(sha) ?? null, (k, sha) => {
        const kindCrls = crls.get(k.kind), tcb = k.kind === 'Intel TDX' ? tcbs.get(fmspcOf(k)) : null;
        return verifyKept(k, { fileName: `${sha}.json`, allowDev: has('allow-dev'), allowDebug: has('allow-debug'), allowOutdated: has('allow-outdated'), ...(kindCrls ? { crls: kindCrls } : {}), ...(tcb ? { tcb } : {}) });
      });
      process.exitCode = audit.reports.some((r) => !r.ok) ? 1 : 0;
      if (has('json')) return console.log(JSON.stringify({ since, ...(task !== undefined ? { task } : {}), answers: audit.answers, noReport: audit.noReport, reports: audit.reports.map((r) => ({ ...r, lastAt: new Date(r.lastAt).toISOString() })) }, null, 2));
      return console.log(sealedAuditLines(audit, since, task).join('\n'));
    }
    if (has('json')) return console.log(JSON.stringify(rows, null, 2));
    if (has('csv')) return console.log(sealedCsv(rows, new Map(readTaskBook(home('router', 'tasks.json')).filter((j) => j.images?.length).map((j) => [j.name, j.images!]))));
    // For one job, a last line on whether every answer of it went sealed, and where the ones that did not were answered.
    // For the whole router, a last line on which of the sealed answers came from jobs kept private, from its book on disk.
    const closing = task === undefined ? privateJobsSealedLine(rows, privateTaskNames(home('router', 'tasks.json'))) : jobSealedLine(kept, task, windowMs(since), Date.now(), privateTaskNames(home('router', 'tasks.json')).has(task), privateTaskSince(home('router', 'tasks.json')).get(task), readTaskBook(home('router', 'tasks.json')).find((j) => j.name === task)?.images);
    return console.log([...sealedReport(rows, since, task), ...(closing ? [closing] : [])].join('\n'));
  }
  if (cmd === 'spend') {
    const byFlag = flag('by', 'model');
    const by = byFlag === 'provider' || byFlag === 'task' || byFlag === 'day' || byFlag === 'agent' || byFlag === 'kind' || byFlag === 'network' || byFlag === 'weights' || byFlag === 'root' ? byFlag : 'model';
    // By day it is your books of what the router paid, a week unless --since says otherwise.
    const since = flag('since', by === 'day' || has('holder') ? '7d' : '24h')!;
    // --task <name>: one job's answers alone, by the task name it was sent with (x-orrery-task), as the spend tool reads it.
    const task = has('task') ? flag('task') ?? '' : undefined;
    if (task !== undefined && !/^[A-Za-z0-9._:\-]{1,64}$/.test(task)) {
      process.exitCode = 1;
      return console.log('--task: the name the job was sent with, letters, digits, . _ : - (at most 64)');
    }
    // By task, and with --private, the jobs kept private, from the router's book on disk.
    const onlyPriv = has('private');
    const privNames = by === 'task' || onlyPriv ? privateTaskNames(home('router', 'tasks.json')) : new Set<string>();
    if (onlyPriv && !privNames.size) return console.log(noPrivateJobsLine(readTaskBook(home('router', 'tasks.json')).length));
    // --private: the answers of the jobs kept private alone, so every line below counts those only.
    const spendTrips = readTrips(home('router', 'trips.jsonl')).filter((t) => (task === undefined || t.task === task) && (!onlyPriv || (!!t.task && privNames.has(t.task))));
    const { rows, total } = summarize(spendTrips, by, windowMs(since));
    const none = `No answers${task ? ` for ${task}` : ''}${onlyPriv ? ' of jobs kept private' : ''} in the last ${since}. The router logs each answer it pays for to ${home('router', 'trips.jsonl')}.`;
    // Everything holding the network token did for this router, or for the job, on its own: a week unless --since says.
    if (has('holder')) {
      const lines = holderLines(spendTrips, windowMs(since));
      if (!total.answers) return console.log(none);
      // Answers paid in full where a holder price was listed: what it would have taken off, after the rest.
      const could = couldSaveLine(couldSave(spendTrips, windowMs(since)));
      if (!lines.length) return console.log([holderNoneLine(since, total.answers, task), could].filter((l) => l).join('\n'));
      return console.log([holderHeader(since, total.answers, task), ...lines, could].filter((l) => l).join('\n'));
    }
    // The rows alone, for a spreadsheet or an expense report: nothing else is printed, so it can go straight to a file.
    const sealedRows = onlyPriv ? sealedByKey(spendTrips, by, windowMs(since)) : undefined;
    if (has('csv')) return console.log(spendCsv(rows, by, sealedRows));
    // Answers that came from the next node after another did not answer: that node was signed nothing.
    const skips = skipped(spendTrips, windowMs(since));
    // Requests no node answered: nothing was signed for them, and the router keeps them apart from the answers.
    const unanswered = unansweredIn(readUnanswered(home('router', 'unanswered.jsonl')), windowMs(since));
    // What holding the network token took off these answers, at the nodes that priced them for holders.
    const held = heldSaved(spendTrips, windowMs(since));
    // The part of the bill that went to an enclave this router verified.
    const sealedPart = privateSpend(spendTrips, windowMs(since));
    const lanPart = lanSpend(spendTrips, windowMs(since));
    if (has('json')) return console.log(JSON.stringify({ since, by, ...(task ? { task } : {}), ...(onlyPriv ? { privateJobsOnly: true } : {}), private: { answers: sealedPart.answers, usd: usd(sealedPart.units) }, traveled: { ...traveled(spendTrips, windowMs(since)), line: traveledLine(traveled(spendTrips, windowMs(since))) }, weights: { ...weightsSpend(spendTrips, windowMs(since)), line: weightsSpendLine(weightsSpend(spendTrips, windowMs(since))) }, lan: { answers: lanPart.answers, usd: usd(lanPart.units) }, rows: [...rows, total].map((r) => ({ key: r.key, answers: r.answers, inputTokens: r.inputTokens, outputTokens: r.outputTokens, usd: usd(r.units), cacheKept: r.cacheKept, ...(r !== total && privNames.has(r.key) ? { private: true } : {}), ...(r !== total && sealedRows ? { sealedAnswers: sealedRows.get(r.key) ?? 0 } : {}) })), afterANodeDidNotAnswer: { answers: skips.answers, nodes: skips.nodes }, finishedByAnotherNode: skips.resumed, held: { answers: held.answers, usd: usd(held.units), off: held.offs } }, null, 2));
    if (!total.answers) return console.log(`${none}${unanswered.requests && !task && !onlyPriv ? ` ${unansweredNote(unanswered)}` : ''}`);
    const line = (r: { key: string; answers: number; inputTokens: number; outputTokens: number; units: bigint; cacheKept: number }) => `${r.key.padEnd(26)} ${String(r.answers).padStart(7)} ${r.answers === 1 ? 'answer ' : 'answers'}  ${r.inputTokens.toLocaleString('en-US').padStart(10)} in  ${r.outputTokens.toLocaleString('en-US').padStart(9)} out  ${`$${usd(r.units)}`.padStart(11)}${r.cacheKept ? `  ${r.cacheKept} kept for cache` : ''}`;
    console.log(`${task ? `${task}, ` : ''}last ${since}, by ${by}${onlyPriv ? ', jobs kept private only' : ''}`);
    for (const r of rows) console.log(`${line(r)}${sealedRows ? `  ${sealedOfCell(r.answers, sealedRows.get(r.key) ?? 0)}` : ''}${privNames.has(r.key) ? '  private' : ''}`);
    console.log(line(total));
    if (onlyPriv) console.log(privateOnlySpendLine(summarize(spendTrips, 'task', windowMs(since)).rows.filter((r) => r.key !== '(no task)').length, privNames.size, since));
    else if (by === 'task' && !task && privateJobsLine(rows.filter((r) => privNames.has(r.key)).length, rows.filter((r) => r.key !== '(no task)').length)) console.log(privateJobsLine(rows.filter((r) => privNames.has(r.key)).length, rows.filter((r) => r.key !== '(no task)').length));
    // Your books by day end with the month so far, whatever the window.
    if (by === 'day') console.log(spentMonthLine(spentThisMonth(spendTrips)));
    if (held.answers) console.log(heldSavedLine(held));
    // Answers paid in full where a holder price was listed: what it would have taken off, beside what holding did.
    const couldPart = couldSave(spendTrips, windowMs(since));
    if (couldPart.answers) console.log(couldSaveLine(couldPart));
    if (heldOnly(spendTrips, windowMs(since))) console.log(heldOnlyLine(heldOnly(spendTrips, windowMs(since))));
    if (firstOpenAnswers(spendTrips, windowMs(since))) console.log(firstOpenLine(firstOpenAnswers(spendTrips, windowMs(since))));
    if (rodeRelayLane(spendTrips, windowMs(since))) console.log(rodeRelayLaneLine(rodeRelayLane(spendTrips, windowMs(since))));
    if (wentAhead(spendTrips, windowMs(since)).answers) console.log(`${wentAheadLine(wentAhead(spendTrips, windowMs(since)))}\n${wentAheadAtLine(wentAheadAt(spendTrips, windowMs(since)))}`);
    if (keptSlotAnswers(spendTrips, windowMs(since))) console.log(`${keptSlotLine(keptSlotAnswers(spendTrips, windowMs(since)))}\n${keptSlotAtLine(keptSlotAt(spendTrips, windowMs(since)))}`);
    if (placeResumedAnswers(spendTrips, windowMs(since))) console.log(`${placeResumedLine(placeResumedAnswers(spendTrips, windowMs(since)))}\n${placeResumedAtLine(placeResumedAt(spendTrips, windowMs(since)))}`);
    if (holderAskedSpend(spendTrips, windowMs(since)).answers) console.log(holderAskedLine(holderAskedSpend(spendTrips, windowMs(since))));
    if (sealedPart.answers) console.log(privateSpendLine(sealedPart, total, task));
    // The bill of the private jobs: where its answers not sealed came from, by when each job was made private.
    if (onlyPriv && privateSinceLine(spendTrips, privateTaskSince(home('router', 'tasks.json')), windowMs(since))) console.log(privateSinceLine(spendTrips, privateTaskSince(home('router', 'tasks.json')), windowMs(since)));
    if (traveledLine(traveled(spendTrips, windowMs(since)))) console.log(traveledLine(traveled(spendTrips, windowMs(since))));
    if (weightsSpendLine(weightsSpend(spendTrips, windowMs(since)))) console.log(weightsSpendLine(weightsSpend(spendTrips, windowMs(since))));
    if (lanPart.answers) console.log(lanSpendLine(lanPart, total, lanHeld(spendTrips, windowMs(since)), lanHeldSaved(spendTrips, windowMs(since))));
    if (skips.answers || skips.resumed) console.log(skipNote(skips));
    if (unanswered.requests && !task && !onlyPriv) console.log(unansweredNote(unanswered));
    // By files root, each :root- row is a model name: the last line says it asks for the same weight files again.
    if (by === 'root' && rootSpendHint(rows)) console.log(rootSpendHint(rows));
    return;
  }
  if (cmd === 'peers' && flag('check')) {
    // A router before it is added as a peer: its notes and its /orrery/peers, read once (through --proxy when set).
    const target = flag('check')!;
    if (!/^https?:\/\/\S+$/.test(target)) throw new Error('--check needs a router address, e.g. --check http://<host>:7171 or http://<host>:7171#<key>');
    const base = target.split('#')[0].replace(/\/$/, '');
    const notes = await fetchNode(`${base}/orrery/notes`, { timeoutMs: 5_000 }).then(async (r) => (r.ok ? r.json() : `${r.status}`)).catch((e: Error) => e.message);
    const intros = await fetchNode(`${base}/orrery/peers`, { timeoutMs: 5_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // The local router's map, when it runs: which of the nodes that router names would be new to it.
    const mine = await fetchWithTimeout(`${flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '')}/orrery/status`, { timeoutMs: 2_000 })
      .then(async (r) => (r.ok ? new Set(((await r.json()) as { providers?: { address: string }[] }).providers?.map((p) => p.address) ?? []) : null)).catch(() => null);
    const out = peerCheck(target, notes, intros, Date.now(), mine);
    if (!out.ok) process.exitCode = 1;
    return console.log(out.lines.join('\n'));
  }
  if (cmd === 'peers' && has('relays')) {
    // The peers' relays as --proxy lines, from the local router's status: nothing goes to a peer or a node.
    const routerUrl = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
    const status = (await fetchWithTimeout(`${routerUrl}/orrery/status`, { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as Parameters<typeof peersReport>[0] | null;
    if (!status) {
      process.exitCode = 1;
      return console.log(`No router answers at ${routerUrl}. Start one with: ${CLI} router --peer <url>#<key>`);
    }
    const laneOn = (status as { holder?: { lane?: boolean } | null }).holder?.lane === true;
    const inUseNow = (status as { peerRelays?: string[] }).peerRelays ?? [];
    if (has('json')) return console.log(JSON.stringify(relayChoicesJson(status.peers ?? [], laneOn, inUseNow), null, 2));
    return console.log(relayChoices(status.peers ?? [], laneOn, inUseNow).join('\n'));
  }
  if (cmd === 'lan') {
    // Asks only the router on this computer (or the one --router names) for its status, and prints what it says of its
    // own network: what it hears there, who it met, what it took and refused, and how the near route went.
    const routerUrl = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
    const draw = async (): Promise<boolean> => {
      const status = await fetchWithTimeout(`${routerUrl}/orrery/status`, { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!status) {
        console.log(`No router answers at ${routerUrl}. Start one with: ${CLI} router --lan-listen`);
        return false;
      }
      const st = status as Parameters<typeof lanReport>[0];
      console.log(has('json') ? JSON.stringify(lanJson(st), null, 2) : lanReport(st).join('\n'));
      return true;
    };
    if (!has('watch')) {
      if (!(await draw())) process.exitCode = 1;
      return;
    }
    // --watch: drawn again every few seconds until Ctrl-C, like orrery peers --watch, so nodes heard, routers met and
    // answers at the holder price show as they happen.
    const every = watchEvery(flag('every'));
    for (;;) {
      if (process.stdout.isTTY) process.stdout.write('\x1b[2J\x1b[H');
      console.log(watchHead(every));
      await draw();
      await new Promise((r) => setTimeout(r, every * 1000));
    }
  }
  if (cmd === 'peers') {
    // Asks only the router on this computer (or the one --router names) for its status: nothing goes to a peer or a node.
    const routerUrl = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
    const draw = async (): Promise<boolean> => {
      const status = await fetchWithTimeout(`${routerUrl}/orrery/status`, { timeoutMs: 3_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!status) {
        console.log(`No router answers at ${routerUrl}. Start one with: ${CLI} router --peer <url>#<key>`);
        return false;
      }
      const st = status as Parameters<typeof peersReport>[0];
      console.log(has('json') ? JSON.stringify({ summary: peersSummary(st.peers ?? []), peers: byTrust(st.peers ?? []), relay: st.relay ?? null, discovery: st.discovery ?? null }, null, 2) : peersReport(st).join('\n'));
      return true;
    };
    if (!has('watch')) {
      if (!(await draw())) process.exitCode = 1;
      return;
    }
    // --watch: drawn again every few seconds until Ctrl-C, on a cleared screen in a terminal and under a time line
    // otherwise, so peers answering, going quiet or being met show as they happen.
    const every = watchEvery(flag('every'));
    for (;;) {
      if (process.stdout.isTTY) process.stdout.write('\x1b[2J\x1b[H');
      console.log(watchHead(every));
      await draw();
      await new Promise((r) => setTimeout(r, every * 1000));
    }
  }
  if (cmd === 'doctor') {
    const walletPath = walletFlag();
    const address = flag('address');
    const sessionPath = home('router', 'session.json');
    const lines = await doctor({ routerHome: home('router'), walletFile: !address && !!walletPath && existsSync(expand(walletPath)), rpc: rpc(), mint: mint(), session: existsSync(sessionPath) ? loadKeypair(sessionPath).publicKey : undefined, wallet: address ? new PublicKey(address) : walletPath ? loadKeypair(expand(walletPath)).publicKey : undefined, router: flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!, deposit: dollars(flag('deposit', '2')!), allowDev: has('allow-dev-enclaves'), version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, pins: home('router', 'pins.json') });
    console.log(has('json') ? JSON.stringify(lines.map((l) => ({ ...l, what: l.what.trim() })), null, 2) : render(lines));
    if (lines.some((l) => l.ok === false)) process.exitCode = 1;
    return;
  }
  if (cmd === 'wallet') {
    // A wallet file for someone who has none; only its address is ever printed.
    if (sub === 'new') {
      const out = resolvePath(expand(flag('out', home('wallet.json'))!));
      const { address } = newWallet(out);
      return console.log(walletNextSteps(out, address, flag('deposit', '2')!, CLI, out === resolvePath(home('wallet.json')) && !process.env.ORRERY_WALLET));
    }
    if (sub === 'address') {
      const path = expand(flag('wallet', process.env.ORRERY_WALLET ?? home('wallet.json'))!);
      if (!existsSync(path)) throw new Error(`there is no wallet at ${path}. ${CLI} wallet new makes one`);
      return console.log(loadKeypair(path).publicKey.toBase58());
    }
    throw new Error(`usage: ${CLI} wallet new [--out <file>]   or   ${CLI} wallet address [--wallet <file>]`);
  }
  if (cmd === 'withdraw') return withdraw();
  if (cmd === 'leave') return leave();
  if (cmd === 'router') return router();
  if (cmd === 'mcp') {
    const agent = flag('agent', process.env.ORRERY_AGENT) || null;
    if (agent && !AgentBook.valid(agent)) throw new Error('--agent takes a name of letters, digits and ._:- up to 64 characters, e.g. --agent researcher');
    if (!has('paid-by') && has('invite')) throw new Error(NO_SITE);
    if (!has('paid-by') && has('pay')) throw new Error('--pay goes with --paid-by and a site that charges for its answers. Your own router pays from its own wallet');
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }, folder = flag('files'), hosts = flag('web');
    if (has('files') && (!folder || folder.startsWith('--'))) throw new Error('--files takes the folder an agent may ask about, e.g. --files ~/Documents/contracts');
    const own = { ...(folder ? { shelf: new Shelf(expand(folder)) } : {}), ...(has('web') ? { web: new Web(hosts?.startsWith('--') ? '' : hosts) } : {}), ...(has('keep-names') ? { kept: agentKeeper() } : {}), ...(has('notes') ? { notes: () => ownNotes() } : {}) };
    if (has('paid-by')) return mcpPaidBy(version, own);
    return serveMcp(flag('router', process.env.ORRERY_ROUTER_URL ?? `http://127.0.0.1:${ROUTER_PORT}`)!, version, undefined, agent, { near: mcpNear(process.argv, process.env), private: mcpPrivate(process.argv, process.env), ...own });
  }
  if (cmd === 'models') return listModels();
  if (cmd === 'quote') {
    const model = sub;
    if (!model) throw new Error(`usage: ${CLI} quote <model> [--in 2000 | --prompt "..." | --text "..."] [--out 500 | --images 1] [--cached 0.8] [--json] [--router <url>] [--chain]`);
    // A router running on this computer already holds every node's price list: ask it, and nothing is read from the chain.
    // Its quote also says what this wallet's $OREY does for the model. Without one (or with --chain) the lists are read.
    const quoteAt = flag('router', `http://127.0.0.1:${ROUTER_PORT}`)!.replace(/\/$/, '');
    const quoteQ = new URLSearchParams({ model });
    for (const k of ['in', 'out', 'prompt', 'text', 'images', 'cached']) { const v = flag(k); if (v !== undefined) quoteQ.set(k, v); }
    const fromRouter = has('chain') ? null : ((await fetchWithTimeout(`${quoteAt}/orrery/quote?${quoteQ}`, { timeoutMs: 2_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as ({ text?: string } & Record<string, unknown>) | null);
    if (fromRouter?.text) {
      const { text: quoted, ...fields } = fromRouter;
      if (has('json')) return console.log(JSON.stringify(fields, null, 2));
      return console.log(`${quoted}\n${routerQuoteNote(quoteAt)}`);
    }
    const registry = new Registry(rpcConnection(rpc()), { allowDev: has('allow-dev-enclaves'), measurements: [] });
    await registry.refresh();
    // A model listed for embeddings, reranking or speech has no output to price; speech is billed on its text, so the
    // text to speak (--text, or --prompt) is counted the way a node bills it, one input token per 4 characters.
    const kind = quoteKind(registry.offering(), model);
    const prompt = flag('text') ?? flag('prompt');
    const images = kind === 'image' ? imageCount({ n: flag('images', '1') }) : 0;
    const inTokens = prompt ? (kind === 'speech' || kind === 'image' ? speechTokens(prompt) : estimateInputTokens({ messages: [{ role: 'user', content: prompt }] })) : Number(flag('in', kind === 'image' ? '50' : '2000'));
    const outTokens = kind === 'chat' ? Number(flag('out', '500')) : images * IMAGE_TOKENS;
    const cachedShare = Math.max(0, Math.min(1, Number(flag('cached', '0.8'))));
    const rows = quote(registry.offering(), model, inTokens, outTokens, cachedShare);
    // What this computer's router saw of each node, from the records it keeps in its home: no request is made for it.
    const watched = loadWatched(home('router', 'watched.json'));
    const seen = new Stats(home('router', 'observed.json'));
    const billsBy = new Map(bills(readTrips(home('router', 'trips.jsonl')), 86_400_000).map((x) => [x.provider, x]));
    const saw = (address: string) => sawText(watched.get(address), seen.all().get(address), Date.now(), billsBy.get(address));
    if (has('json')) return console.log(JSON.stringify({ model, ...(kind === 'chat' ? {} : { kind }), ...(kind === 'speech' && prompt ? { chars: prompt.length } : {}), ...(images ? { images } : {}), inTokens, outTokens, cachedShare, rows: rows.map((r) => ({ ...r, full: usd(r.full), cached: r.cached === null ? null : usd(r.cached), saw: saw(r.address) || null })) }, null, 2));
    return console.log(renderQuote(model, inTokens, outTokens, cachedShare, rows, saw, { kind, ...(kind === 'speech' && prompt ? { chars: prompt.length } : {}), ...(images ? { images } : {}) }));
  }
  if (cmd === 'enclave') {
    // orrery enclave verify: every check a router runs before it seals a prompt, one line each, on your own machine.
    //   --node <listing>            a node on the network: its claim from chain, its report from the node itself
    //   --report <f> --vcek <f>     an AMD SEV-SNP report and the chip's certificate
    //   --quote <f>                 an Intel TDX quote
    const reportPath = flag('report'), vcekPath = flag('vcek'), quotePath = flag('quote'), nodeAddr = flag('node'), keptPath = flag('kept');
    if (argv[1] !== 'verify' || !(nodeAddr || quotePath || keptPath || (reportPath && vcekPath))) throw new Error('usage: orrery enclave verify --node <listing address> | --report <report.bin> --vcek <vcek.der> | --quote <tdx-quote.dat> | --kept <reports/sha256.json>  [--allow-dev] [--measurement <hex>] [--key <hex>] [--allow-debug] [--allow-outdated] [--any-enclave-image] [--min-firmware <b.t.s.m>] [--offline] [--crl <file,...>] [--tcb <file>]');
    const want = (own: Buffer, name: string) => (flag(name) ? Buffer.from(flag(name)!, 'hex') : Buffer.from(own));
    // --min-firmware 3.0.8.115: refuse an AMD chip below this level (boot loader . trusted OS . SNP . microcode).
    const minFirmware = flag('min-firmware') ? parseFirmware(flag('min-firmware')!) : null;
    if (flag('min-firmware') && !minFirmware) throw new Error('--min-firmware is four numbers: <boot loader>.<tee>.<snp>.<microcode>, e.g. 3.0.8.115');
    // --crl a.crl,b.crl and --tcb tdx-<fmspc>.json: the chip maker's lists from files, e.g. copied from ~/.orrery on a
    // machine that was online, so a computer with no network still runs revocation and Intel's patch level.
    const crlFiles = flag('crl') ? readCrlFiles(flag('crl')!.split(',').filter(Boolean).map((p) => expand(p))) : undefined;
    const tcbFile = flag('tcb') ? readTcbFile(expand(flag('tcb')!)) : undefined;
    if (nodeAddr) {
      const info = await rpcConnection(rpc()).getAccountInfo(new PublicKey(nodeAddr));
      if (!info) throw new Error(`no listing at ${nodeAddr}; orrery providers prints every listing's address`);
      const p = decodeProvider(info.data);
      const hwNode = p.teeKind === 1 || p.teeKind === 2;
      const crls = !hwNode ? undefined : crlFiles ?? (has('offline') ? undefined : await fetchCrls(p.teeKind === 2 ? 'amd' : 'intel', home('crl')).catch(() => undefined));
      const tcbFor = tcbFile ? async () => tcbFile : has('offline') ? undefined : (fmspc: string) => fetchTcbInfo(fmspc, home('tcb'));
      const audit = await auditEnclave(p, { allowDebug: has('allow-debug'), crls, minFirmware, allowOutdated: has('allow-outdated'), tcbFor, fullCheck: has('full-check'), anyImage: has('any-enclave-image') });
      const gap = audit.unchecked.length ? listGaps({ kind: p.teeKind === 2 ? 'AMD SEV-SNP' : 'Intel TDX', crls: !audit.unchecked.includes('revocation'), tcb: !audit.unchecked.includes('patch level') }).line : null;
      if (has('json')) console.log(JSON.stringify(audit, null, 2));
      else {
        console.log(`${nodeAddr} · ${p.endpoint}`);
        console.log(renderChecks(audit.checks) || '· this node does not claim an enclave');
        console.log(audit.ok ? `\n${audit.reason}.` : audit.unchecked.length ? `\nNot verified with --full-check: ${audit.reason}. A router started without it seals prompts to this node.` : `\nNot verified: ${audit.reason}. A router sends this node no private prompts.`);
        if (audit.checks.length) console.log('Checked on this computer against the chip maker’s roots; no attestation service was asked.');
        if (gap) console.log(gap);
      }
      process.exitCode = audit.ok ? 0 : 1;
      return;
    }
    if (keptPath) {
      // --kept: a report the router kept behind sealed answers, checked with nothing but the file (and the chip maker's
      // revocation list and, for Intel, its TCB list, unless --offline).
      const k = parseKept(readFileSync(expand(keptPath), 'utf8'));
      if (!k) throw new Error(`${keptPath} is not a report your router kept; they are in ~/.orrery/router/reports/<sha256>.json`);
      const hw = k.kind === 'Intel TDX' || k.kind === 'AMD SEV-SNP';
      let dev = false;
      try {
        dev = JSON.parse(Buffer.from(k.report, 'base64').toString('utf8')).dev === true;
      } catch {
        dev = false;
      }
      const online = hw && !dev && !has('offline');
      const crls = hw && !dev && crlFiles ? crlFiles : online ? await fetchCrls(k.kind === 'AMD SEV-SNP' ? 'amd' : 'intel', home('crl')).catch(() => undefined) : undefined;
      const tcb = hw && !dev && k.kind === 'Intel TDX' && tcbFile ? tcbFile : online && k.kind === 'Intel TDX' ? await fetchTcbInfo(tdxFmspc(Buffer.from(k.report, 'base64')) ?? '', home('tcb')).catch(() => null) : null;
      const gaps = hw && !dev ? listGaps({ kind: k.kind as 'Intel TDX' | 'AMD SEV-SNP', crls: !!crls, tcb: !!tcb }) : { notChecked: [], line: null };
      const v = verifyKept(k, { fileName: basename(keptPath), allowDev: has('allow-dev'), allowDebug: has('allow-debug'), allowOutdated: has('allow-outdated'), minFirmware, ...(crls ? { crls } : {}), ...(tcb ? { tcb } : {}) });
      const short = v.ok && has('full-check') && gaps.notChecked.length > 0;
      if (has('json')) console.log(JSON.stringify({ ok: v.ok && !short, dev: v.dev, reason: v.reason, node: k.node, kind: k.kind, image: k.image, sha256: k.sha256, verdictThen: k.verdict, checks: v.checks, notChecked: gaps.notChecked }, null, 2));
      else {
        console.log(keptHeader(k).join('\n'));
        console.log(renderChecks(v.checks));
        console.log(v.ok ? `\n${v.reason}.` : `\nNot verified: ${v.reason}.`);
        console.log(`Checked on this computer with nothing but this file${hw && !dev ? `, ${k.kind === 'AMD SEV-SNP' ? 'AMD’s public roots' : 'Intel’s public root'}${crls ? ' and revocation list' : ''}` : ''}; no router, node or attestation service was asked. ${k.sha256} is the report hash the node put on chain.`);
        if (gaps.line) console.log(gaps.line);
        if (short) console.log(`Not verified with --full-check: ${gaps.notChecked.join(' and ')} not checked.`);
      }
      process.exitCode = v.ok && !short ? 0 : 1;
      return;
    }
    // The chip maker's revocation lists (and for Intel its TCB list) are read too: from --crl/--tcb when given, else
    // fetched from AMD or Intel and kept in ~/.orrery, unless --offline.
    const crls = crlFiles ?? (has('offline') ? undefined : await fetchCrls(quotePath ? 'intel' : 'amd', home('crl')));
    const gaps = listGaps({ kind: quotePath ? 'Intel TDX' : 'AMD SEV-SNP', crls: !!crls, tcb: !!tcbFile || !has('offline') });
    const v = quotePath
      ? await (async () => { const quote = readFileSync(expand(quotePath)); const q = parseTdxQuote(quote); return verifyTdx({ quote, measurement: want(tdxImage(q), 'measurement'), enclaveKey: want(q.reportData.subarray(0, 32), 'key'), allowDebug: has('allow-debug'), crls, allowOutdated: has('allow-outdated'), ...(tcbFile ? { tcb: tcbFile } : has('offline') ? {} : { tcb: await fetchTcbInfo(tdxFmspc(quote) ?? '', home('tcb')) }) }); })()
      : (() => { const report = readFileSync(expand(reportPath!)); const r = parseSnpReport(report); return verifySnp({ report, vcek: readFileSync(expand(vcekPath!)), measurement: want(r.measurement, 'measurement'), enclaveKey: want(r.reportData.subarray(0, 32), 'key'), allowDebug: has('allow-debug'), crls, minFirmware }); })();
    const short = v.ok && has('full-check') && gaps.notChecked.length > 0;
    // A TDX quote's image, and the five measurements it is made of, for whoever wants to pin it or compare it with a build.
    const tdx = quotePath && 'quote' in v && v.quote && 'rtmr' in v.quote ? v.quote : null;
    if (has('json')) console.log(JSON.stringify({ ok: v.ok && !short, reason: v.reason, ...(tdx ? { image: tdxImage(tdx).toString('hex'), measurements: { mrtd: tdx.mrtd.toString('hex'), ...Object.fromEntries(tdx.rtmr.map((r, i) => [`rtmr${i}`, r.toString('hex')])) } } : {}), checks: v.checks ?? [], notChecked: gaps.notChecked }, null, 2));
    else {
      console.log(v.checks?.length ? renderChecks(v.checks) : `✗ ${v.reason}`);
      if (tdx) console.log(`\n${tdxImageLines(tdx).join('\n')}`);
      console.log(v.ok ? `\n${v.reason}.` : `\nNot verified: ${v.reason}.`);
      if (!flag('measurement')) console.log('The image is taken from the report itself; pass --measurement <hex> to require the one you expect.');
      console.log(`Checked on this computer with ${quotePath ? 'Intel’s public root' : 'AMD’s public roots'}${crls ? ' and revocation list' : ''}; no attestation service was asked.`);
      if (gaps.line) console.log(gaps.line);
      if (short) console.log(`Not verified with --full-check: ${gaps.notChecked.join(' and ')} not checked.`);
    }
    process.exitCode = v.ok && !short ? 0 : 1;
    return;
  }
  if (cmd === 'providers') return listProviders();
  if (cmd === 'provider') return provider(sub ?? 'start');
  if (cmd === 'channels') return listChannels();
  if (cmd === 'close') {
    const walletPath = walletFlag();
    if (!sub || !walletPath) throw new Error(`usage: ${CLI} close <channel> --wallet <keypair.json> [--finish]`);
    const w = loadKeypair(expand(walletPath));
    const ch = new PublicKey(sub);
    const conn = rpcConnection(rpc());
    const info = await conn.getAccountInfo(ch);
    if (!info) return console.log(`${ch.toBase58()} is already closed; whatever its node did not redeem, and the account rent, went back to the wallet that opened it`);
    const c = decodeChannel(info.data);
    if (!c.payer.equals(w.publicKey)) throw new Error('this wallet did not open that channel');
    if (!has('finish')) {
      if (c.closingAt !== 0n) return console.log(`already closing; the rest can come back after ${new Date(Number(c.closingAt) * 1000).toISOString()} with --finish`);
      await sendOne(conn, new Transaction().add(ins.requestClose(w.publicKey, ch)), [w]);
      const cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
      return console.log(`closing ${ch.toBase58()}; the provider has ${cfg.closeGraceSecs}s to redeem, then run: ${CLI} close ${ch.toBase58()} --wallet ${walletPath} --finish (or the node may finish the close itself then)`);
    }
    if (c.closingAt === 0n) throw new Error(`start the close first: ${CLI} close ${ch.toBase58()} --wallet ${walletPath}`);
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (now < c.closingAt) throw new Error(`the grace period ends at ${new Date(Number(c.closingAt) * 1000).toISOString()}`);
    const prov = decodeProvider((await conn.getAccountInfo(c.provider))!.data);
    const sig = await sendOne(conn, new Transaction().add(ins.closeChannel(w.publicKey, prov.authority, ch, w.publicKey, c.mint)), [w]);
    return console.log(`closed ${ch.toBase58()}; $${usd(c.deposit - c.redeemed)} and the account rent are back in your wallet  tx ${sig}`);
  }
  // A command this CLI does not have: the nearest one, not the whole help.
  if (!COMMANDS.includes(cmd)) throw new Error(unknownCommand(cmd, CLI));
  console.log(HELP);
  process.exitCode = 1;
}

void pda;
sayAsTyped();
main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
