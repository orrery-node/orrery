/** The one line that asks from a terminal with nothing set up, and the first release that has it. */
export const ASK_FROM = '1.17.0';
export const ASK_LINE = 'npx -y orrery-node ask --paid-by orrerynode.com "How do I ask for a raise?"';
/** What a website's own page needs for a question box of its own, and the first release with `orrery desk` behind it. */
export const DESK_FROM = '1.17.0';
export const DESK_HTML = `<script type="module" src="https://desk.example.com/ask.js"></script>
<orrery-ask></orrery-ask>`;
/** The same question from Python: one file (public/ask.py), and nothing to install. */
export const PY_LINE = `curl -sO https://orrerynode.com/ask.py
python3 ask.py "How do I ask for a raise?"`;
export const PY_CODE = `from ask import ask

answer = ask("What should I check before I sign a lease?")
print(answer.text, answer.node, answer.cost)`;
