<p align="center">
  <img src="public/prism-mark.png" alt="Prism" width="88" height="88" />
</p>

<h1 align="center">Prism</h1>

<p align="center">
  <strong>Build your own AI swarm.</strong><br />
  <em>Only variety can absorb variety.</em> — W. Ross Ashby
</p>

Some problems come back every week. Prism lets you keep the team you built to solve them.

Connect AI agents on a canvas without writing code. Give each one a role and a model, choose what they can see, and follow the work from the first brief to the final recommendation. Next week, change the evidence and run the same team again.

<p align="center">
  <a href="https://paino.io/#prism"><img src="https://paino.io/projects/prism.jpg" alt="Watch the Prism demo: build a team, connect a Skeptic and inspect the handoffs" width="720" /></a><br />
  <a href="https://paino.io/#prism"><strong>▶ Watch the 1:42 demo</strong></a> · <a href="#quickstart">Try it without an API key</a>
</p>

**Try 04 Swarm** · [Start Prism locally](#quickstart) and build a working page. Watch a reviewer block a missing requirement, repair the page and compare both revisions. No API key required for practice.

## One brief, three perspectives

**A customer requests a demo. The request lands in the CRM, but nobody follows up. What should we change first?**

In the film, three specialists get the same brief independently. Each sends its answer to a **Judge**. Here’s an example of what each could contribute:

| Role | Contribution |
| --- | --- |
| Designer | “Tell the customer when to expect a reply.” |
| Engineer | “Assign an owner as soon as the request arrives.” |
| Skeptic | “What happens if that person is away?” |
| Judge | “Test the handoff: submit a request while the owner is out and check that a backup receives it.” |

Open **Trace** to see what each agent received and what it passed along. If the next problem is duplicate requests from a double tap on mobile, keep the team and give it the new evidence.

## Quickstart

Install [Node.js](https://nodejs.org/) with npm (tested on Node 22). If you have Git, run all four commands below. Otherwise, [download the ZIP](https://github.com/0xalphaprime/prism/archive/refs/heads/master.zip), extract it, open a terminal in the extracted folder and run only the last two commands.

```bash
git clone https://github.com/0xalphaprime/prism.git
cd prism
npm ci --ignore-scripts
npx next dev --hostname 127.0.0.1 --port 3001
```

Open **[Prism on your computer](http://127.0.0.1:3001)**. Leave the terminal running while you explore. Press `Ctrl+C` there to stop the server.

### Swarm Studio — build, review, repair

1. Open **[04 Swarm](http://127.0.0.1:3001/swarm)** → **Run practice**. A local, deterministic exercise builds a fictional trail guide. It uses the real checkpoint and review workflow, not an AI model.
2. **Product review** spots a missing rain plan. Click **Repair & recheck**. Open **Rain plan** in the new preview. Select the earlier **Changes required** checkpoint to see the old version.
3. Click **Back to latest** → **Keep locally** → **Download page**. Nothing is deployed.

For your own brief, choose **Use my models**. The [Swarm guide](docs/SWARM.md) covers setup, editable assignments, local storage, spending limits and recovery. Use the loopback address above, not a public tunnel.

### Your first handoff — no API key needed

1. In **Lab**, select **Starter MoA** from the **Patch** menu. This built-in team uses a Researcher, Writer and Critic. The film shows a custom team.
2. Follow the lines from **Context Hub** through **Split** to the three agents and back to the **Judge**.
3. Click **Step** once. **Trace** opens with *Stepped Context Hub.* Look for **Hub notes** to read the brief. This first step runs locally without calling a model.
4. Return to **Canvas**. Choose **Add tile → Agent** and double-click the new tile to give it a role. Try a Skeptic who asks, “What assumption would make this fail?”

Prism saves your canvas in this browser. Use **More → Export** for a portable copy. Check the context and run history before sharing it.

### Run the models

The next step in Starter MoA uses a model. To run the original team, select **Starter MoA** and remove any extra tiles you added, or start with a fresh copy from **More → Template**.

1. Create `.env.local` in the project folder. Use [`.env.example`](.env.example) to find the setting for your provider. For example, set `OPENAI_API_KEY` for OpenAI or `OLLAMA_BASE_URL` for an existing Ollama server. Keep credentials out of Git.
2. Restart the server with the same `npx` command. Open **Conn → Verify all** to check the connection.
3. Choose a model your provider serves for **Split**, **each agent** and the **Judge**. The preset can mix providers. Enter your question in **Prompt** and add the facts in **Context**.
4. From **Canvas**, click **Reset** to start fresh, then **Step** to inspect one handoff at a time or **Run all** to finish the workflow. Compare the answers in **Trace**.

Cloud models receive the inputs you send them and may incur charges. Start with fictional data.

## Explore further

- **Eval Lab** — compare different team designs on the same set of questions. Start with the included sample set.
- **Board** — collect independent opinions, read the Chair’s memo and compare it with a single generalist’s answer.
- **Builder** — describe a team and generate a starting graph you can edit.

Prism is an early, open-source experiment in mixture-of-agents workflows. It runs and compares teams; it doesn’t train models.

[Product guide](docs/GUIDE.md) · [Research notes](RESEARCH.md) · [Variety toolkit](docs/VARIETY.md) · [Package format](docs/PUBLISH.md) · [Brand](docs/BRAND.md)

## Contributing

Built with Next.js, React, TypeScript, React Flow and Zustand. Issues and pull requests are welcome. Tell us what you tried, what you expected and what happened. Use fictional examples and leave out keys, private prompts and `.env.local` contents.

Contributors keep copyright to their work and license it under the same MIT terms unless we agree otherwise.

## License

[MIT](LICENSE) — Copyright (c) 2026 0xalphaprime.
