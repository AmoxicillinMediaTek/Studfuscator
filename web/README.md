# Studfuscator web

A small page for pasting Lua or Luau and getting the protected source back.
It calls the same engine as the CLI and the Discord bot, so every protection
pass runs and no dialect is treated differently.

## Run it

```sh
cd web
npm install
npm start
```

Then open http://localhost:3000.

`PORT` and `HOST` are optional. The defaults are port 3000 on 127.0.0.1.
The server never starts the Discord bot and does not read the bot token.

## Vercel

The project works as a static site plus one Node function. There are two
supported deployments.

Deploy the repository root:

1. Import the repository in Vercel.
2. Leave the root directory as the repository root.
3. No environment variables are needed.

The root `vercel.json` installs `web/`, runs the build, serves `web/public`
and routes `/api/obfuscate` to `api/obfuscate.js`.

Or set the Vercel root directory to `web`. In that case Vercel uses
`web/vercel.json` and `web/api/obfuscate.js`. The build copies CodeMirror into
`public/vendor/` and the engine into `web/engine/`, so the function is
self-contained inside the project root.

The function uses the same `src/api.js` engine as the CLI, copied at build time
when the web directory is the project root. It does not use worker threads, so
it runs inside the normal Node function runtime. Large
inputs are still limited by the Vercel function duration for your plan; the
default free-plan timeout may be shorter than the local 60 second job limit.

## API

`POST /api/obfuscate` with `Content-Type: application/json`.

```json
{ "code": "print('Hello World')" }
```

Success:

```json
{
  "success": true,
  "language": "Universal (Lua/Luau)",
  "output": "-- [{studfuscator | .gg/KKDyJPCvXz}]\n..."
}
```

Failure:

```json
{ "success": false, "error": "The Lua or Luau source could not be parsed." }
```

The `language` field is one of `Universal (Lua/Luau)`, `Lua 5.1` or `Luau`.
Errors never include stack traces, file paths or environment values.

## Limits

- Request body: 1 MB.
- Per-request job timeout: 60 seconds.
- Rate limit: 60 requests per minute per client address.
- Two builds run at once; up to eight wait in the queue.

## Notes

The server keeps submitted code in memory for the duration of the request and
writes nothing to disk. It does not execute the submitted Lua or Luau. Static
files come from `public/`. CodeMirror 5 comes from `node_modules/codemirror`
and is served under `/vendor/codemirror/`; there is no bundler step. If
CodeMirror is missing the page falls back to plain textareas.
