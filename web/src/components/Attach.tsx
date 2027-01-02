'use client';

import { useMemo, useRef, useState } from 'react';
import { billOf, labsOf, leaving, lengthOf, linesGone, statementOf, wentWith, type Attached } from '@/lib/attach';
import { BILL_QUESTIONS } from '@/lib/questions';
import { staying } from '@/lib/veil';

/** The button beside a question field that opens the file picker. */
export function AddFile({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="att__add" disabled={disabled} onClick={() => input.current?.click()} aria-label="Add a file" title="Add a PDF, a Word file, a photo, an email or text, or drop one here">
        <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16.5 9.2-6.6 6.6a4 4 0 0 1-5.7-5.7l6.9-6.9a2.7 2.7 0 0 1 3.8 3.8l-6.9 6.9a1.3 1.3 0 0 1-1.9-1.9l6.3-6.3" /></svg>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = '';
          if (f.length) onFiles(f);
        }}
      />
    </>
  );
}

/** Where the page is about an email: the way to add one, and one made up for whoever has none at hand. */
export function AddMail({ onFile, onText, disabled }: { onFile: (f: File) => void; onText: (text: string) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add the email or text</b>
        <span>Paste it below, or add an email’s file or a screenshot</span>
      </button>
      <input ref={input} type="file" accept=".eml,message/rfc822,text/plain,image/*" hidden aria-label="The email" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
      <p className="att__none">Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplemail').then((m) => onFile(new File([m.SAMPLE_MAIL], m.SAMPLE_NAME)))}>an email</button> or <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplemail').then((m) => onText(m.SAMPLE_TEXT))}>a text</button> we made up</p>
    </div>
  );
}

/** Where the page is about a contract: the way to add one, and a job offer made up for whoever has none at hand. */
export function AddContract({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  const sample = (both: boolean) => void import('@/lib/samplecontract').then((m) => Promise.all(both ? [m.sampleOffer(), m.sampleBack()] : [m.sampleOffer()])).then(onFiles, () => setGone(true));
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add the contract</b>
        <span>Drop a PDF, a Word file or photos of its pages here, or two versions of one to see what was changed</span>
      </button>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,image/*" multiple hidden aria-label="The contract" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => sample(false)}>a job offer</button> we made up, or at <button type="button" className="att__try" disabled={disabled} onClick={() => sample(true)}>the same offer sent back</button> with changes nobody mentioned.</>}</p>
    </div>
  );
}

/** Where the page is about a bank statement: the way to add one, and eight months of one made up for whoever has none at hand. */
export function AddStatement({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add a bank or card statement</b>
        <span>Drop the CSV file your bank lets you download, or all its monthly PDFs at once</span>
      </button>
      <input ref={input} type="file" accept={STATEMENTS} multiple hidden aria-label="The statement" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplestatement').then((m) => m.sampleStatement()).then((f) => onFiles([f]), () => setGone(true))}>eight months of a statement</button> we made up.</>}</p>
    </div>
  );
}

/** Where the page is about a blood test: the way to add one, and one made up for whoever has none at hand. */
export function AddResults({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add your blood test</b>
        <span>Drop the PDF or a photo of the paper here, or copy the results from your clinic&apos;s site and paste them below</span>
      </button>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.csv,.tsv,application/pdf,text/plain,text/csv,image/*" multiple hidden aria-label="The lab report" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/sampleresults').then((m) => m.sampleResults()).then((f) => onFiles([f]), () => setGone(true))}>a blood test</button> we made up.</>}</p>
    </div>
  );
}

/** Where the page is about a hospital bill: the way to add one, and one made up for whoever has none at hand. */
export function AddBill({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add the itemized bill</b>
        <span>Drop the PDF or a photo of the paper here, or copy the charges from the hospital&apos;s site and paste them below</span>
      </button>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.csv,.tsv,application/pdf,text/plain,text/csv,image/*" multiple hidden aria-label="The itemized bill" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplebill').then((m) => m.sampleBill()).then((f) => onFiles([f]), () => setGone(true))}>a hospital bill</button> we made up.</>}</p>
    </div>
  );
}

/** Where the page is about a résumé: the way to add one, and one made up for whoever has none at hand. */
export function AddResume({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add your résumé</b>
        <span>Drop the PDF or the Word file here, or copy its words and paste them below</span>
      </button>
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain" multiple hidden aria-label="The résumé" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/sampleresume').then((m) => m.sampleResume()).then((f) => onFiles([f]), () => setGone(true))}>a résumé</button> we made up.</>}</p>
    </div>
  );
}

/** Where the page is about a chat: the way to add one, and one made up for whoever has none at hand. */
export function AddChat({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add the chat</b>
        <span>Export it in WhatsApp without media and drop the file here, or copy its lines and paste them below</span>
      </button>
      <input ref={input} type="file" accept=".txt,.zip,text/plain,application/zip" hidden aria-label="The chat" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Nothing at hand? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplechat').then((m) => m.sampleChat()).then((f) => onFiles([f]), () => setGone(true))}>two friends and a cabin</button> we made up.</>}</p>
    </div>
  );
}

/** Where the page is about keys: the way to add what they stand in, and a made-up one. */
export function AddSecrets({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [gone, setGone] = useState(false);
  return (
    <div className="att__mail">
      <button type="button" className="att__drop" disabled={disabled} onClick={() => input.current?.click()}>
        <b>Add the file</b>
        <span>Drop the .env, the config, the log or the code here, or paste below what you pasted elsewhere</span>
      </button>
      <input ref={input} type="file" hidden aria-label="The file with keys in it" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <p className="att__none">{gone ? 'It could not be loaded. Try again in a moment.' : <>Rather not with your own? Look at <button type="button" className="att__try" disabled={disabled} onClick={() => void import('@/lib/samplesecrets').then((m) => m.sampleSecrets()).then((f) => onFiles([f]), () => setGone(true))}>the .env of a bakery</button> we made up.</>}</p>
    </div>
  );
}

/** What banks let people download. */
const STATEMENTS = '.csv,.tsv,.txt,.pdf,text/csv,text/plain,application/pdf';
/** More months of the statement that is there, or another account. */
export function MoreMonths({ onFiles, children }: { onFiles: (f: File[]) => void; children: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="att__try" onClick={() => input.current?.click()}>{children}</button>
      <input ref={input} type="file" accept={STATEMENTS} multiple hidden aria-label="More of the statement" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

/** The file that goes with a question, and a way to take it off again before it does. With `asked`, how much of it went. */
export function FileName({ file, asked, onRemove }: { file: Attached; asked?: string; onRemove?: () => void }) {
  const length = useMemo(() => lengthOf(leaving(file).text, asked === undefined ? undefined : wentWith(file, asked)), [file, asked]);
  const here = staying(file.hidden).length, l = labsOf(file), b = l ? null : billOf(file), s = l || b ? null : statementOf(file);
  return (
    <span className="att">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.5 2h-5v12h7V4zM6.5 8h3M6.5 11h3" /></svg>
      <b>{file.name}</b>
      <span>{l ? `${l.tests.length} results${asked === undefined ? '' : ' went, and nothing else of it'}` : b ? (asked === undefined ? `${b.items.length} charges` : `${(BILL_QUESTIONS as readonly string[]).includes(asked) ? 'what was found' : `${b.items.length} charges`} went, and nothing else of it`) : s ? (asked === undefined ? `${s.rows} lines` : `${linesGone(file, asked)} of its ${s.rows} lines went`) : file.pair && asked === undefined ? '2 versions' : length}</span>
      {here > 0 && <span className="att__kept">{file.photo ? (here === 1 ? '1 detail goes no further' : `${here} details go no further`) : here === 1 ? '1 detail stays here' : `${here} details stay here`}</span>}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Take ${file.name} off`}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m4.5 4.5 7 7M11.5 4.5l-7 7" /></svg>
        </button>
      )}
    </span>
  );
}
