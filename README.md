# Programming Club · CR Rao AIMSCS

## Admin setup

From the project folder on your Mac, run the following in one Terminal window. Enter your chosen admin password at the hidden prompt. Keep this window open while using the site.

```sh
cd "/Users/aadyareddy/Desktop/Mukesh/Projects/PC Website"
export ADMIN_USER=clubadmin
export ADMIN_PASSWORD_HASH="$(python3 -B server.py --hash-password)"
PORT=8780 python3 -B server.py
```

Open http://127.0.0.1:8780/admin and sign in with that username and password. Students can open http://127.0.0.1:8780/. Press Control-C in the server terminal to stop it. To restart in that terminal, repeat the last command. If the port is occupied, check the existing instance or choose a different PORT and use its matching URL.

| Setting | Meaning |
|---|---|
| ADMIN_USER | Exact admin username. |
| ADMIN_PASSWORD_HASH | Salted PBKDF2 hash printed by the password helper. Supply through the environment. |
| PORT | Listening port. Defaults to 8765 when running `python3 server.py`. |
| ALLOWED_HOST | Exact Host header including nonstandard port. Defaults to 127.0.0.1 and PORT. An external hostname assumes an HTTPS reverse proxy forwarding that Host to the loopback listener. |
| EXEC_WORKERS | Concurrent judge jobs. Defaults to 2. |
| CLUB_DB | SQLite path. Defaults to challenges.sqlite3 in the project directory. |

Startup backs up an existing database before its first admin migration. It imports the roster and archived events once. The Overview backup button downloads a database snapshot. Back up assets/events/uploads separately for uploaded images.

The judge needs cc, c++, python3 and a JDK for all four languages. The portal reports missing tools. Linux isolation requires a working bubblewrap installation with user namespaces and accessible compiler/runtime files. Check the startup banner. **UNSANDBOXED - local trusted use only** means submitted programs have the operating-system permissions of the server account. Only run trusted code in that configuration.

## Tests

Run `python3 -B -m unittest discover -s tests -v`. The suite uses temporary databases and exercises real compilers. The isolation test skips when bubblewrap is unavailable.

The optional browser check requires Node, Playwright and Google Chrome. With a disposable server running, set CLUB_TEST_URL to its base URL, ADMIN_USER to its test username and CLUB_TEST_PASSWORD to its test password. Run `node tests/smoke.cjs`.
