# Swarm Studio · local development preview

[Install Prism](../README.md#quickstart) with Node 22 and the full lockfile, including development dependencies. Use a local disk that supports hard links. Open **[04 Swarm](http://127.0.0.1:3001/swarm)** on the same computer as the server. **Run practice** uses local rules to exercise a veto, a repair and a download without model access. It is not evidence of model performance.

## Use your own team

Set `PRISM_SWARM_MODEL` in `.env.local` to a model your provider serves, in `provider:model` format. For example, for a local Ollama installation, replace the placeholder with the exact installed model from `ollama list`:

```dotenv
PRISM_SWARM_MODEL=ollama:your-installed-model
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
```

Optionally set `PRISM_SWARM_REVIEW_MODEL` to a different `provider:model`. By default both reviewers use the builder model in separate requests. For other providers use Prism’s [provider settings](../.env.example). The service must support the chat adapter, output caps, a normal completion reason and token counts. Configuration is not a connection test. Restart the server after changing settings.

1. **New project → Use my models.** Choose a page or a TypeScript module. Try “Build a one-page workshop schedule with a packing list and expandable FAQ.” Add role-specific requirements under **Customize assignments**. Set your total limits. **Create project** saves the brief without requesting inference.
2. **Step** advances one stage; **Run to review** continues until a veto, limit or owner decision. Leave the tab open. **Pause after stage** prevents the next stage, not in-flight work. Click a tile to inspect its output. Completed stage results appear together, not as a token stream.
3. Select **Repair & recheck** to authorize another revision within the same limits. The lead and builders receive previous work in their own role and the blocking feedback. Neither reviewer sees prior votes or a peer’s response. Local integration failure stops before model review. A veto cannot be overridden by choosing Keep.
4. **Keep locally** enables download. **Reject** records your decision without deleting evidence. Inspect downloaded files before using them. Never execute untrusted output solely because reviewers approved it.

## What runs

The fixed engineering workflow uses Prism’s graph readiness checks plus mandatory successful parent results. The lead writes the contract. Two parallel requests each own a different file. Integration fingerprints that revision. Two independent requests assess the same pair of files for product fit and quality. Both must pass before your decision. Use **Lab** for free-form graph editing; Studio does not execute arbitrary Lab imports.

- **Page:** inert HTML body + CSS. A local check restricts tags and CSS; a scriptless sandboxed frame previews the result with a restrictive content policy. No links, external resources, attributes or JavaScript. The kept download is one HTML file.
- **Module:** `solution.ts` and `solution.test.ts`. The local check parses syntax and looks for an export and test imports. It does **not** type-check, install dependencies, run generated tests or prove the implementation correct. Model reviewers inspect source, not a running browser.

This is an isolated artifact workspace, not a shell, container service, repository editor or deployment system. Workers get text packets only. They cannot browse your disk or execute tools through Studio. A role’s *output* may relay information to downstream roles. Do not put secrets or personal data in briefs or assignments.

## Cost and recovery

- Model mode sends project material to the configured providers. They may charge for usage. A full revision normally makes five calls: one lead, two builders and two reviewers. Limits apply across revisions. Each parallel stage reserves all its calls and an input allowance based on UTF-8 bytes, plus 1,024 framing and 2,048 maximum output tokens per call. These are application safeguards, **not** a provider billing cap. Use provider-side limits too. The wall clock starts at project creation and includes pauses. Requests can finish after the deadline; late results stop the run.
- Reopen the same browser origin and use **Recent projects** or **Reload**. A settled checkpoint can continue after a server restart. Replay reads historical outputs without inference. A changed workflow cannot dispatch from an older recipe. Restore the pinned model settings if they changed.
- An outstanding reservation after a crash is not proof of completion. No automatic retries or fallback. Missing usage, invalid verdicts, incomplete output or overruns stop the run. Check the provider’s usage before considering another project; never delete individual records to force a retry.
- Briefs, decisions, outputs and usage live **unencrypted** under `~/.prism/swarm-v1/<project-id>/`, outside the repository. The browser remembers up to 30 recent IDs per origin. **Export local journal** includes your work, not provider credentials. To remove a run, stop the server and remove only its matching directory; clear site data to forget browser shortcuts. Exports and provider copies are separate. The local checksums detect accidental changes, not malicious disk access.
- This is a single-user local tool. Bind to `127.0.0.1`; never expose the development server or share a login. Studio accepts only same-origin HTTP on loopback. Other workspaces’ additional dev hosts must be configured explicitly through `PRISM_DEV_ORIGINS` (comma-separated hostnames); this does not enable remote Studio access.

## Developer checks

Run `npx next typegen`, `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`. Tests use temporary journals and injected test adapters, not paid requests. The production build fetches fonts. Use **Run practice** after a clean install to test the complete browser path.
