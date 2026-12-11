# CIC Gateway

Node.js 20 + TypeScript + Express. Full behaviour is described in [spec.md](spec.md); the endpoints in [openapi.yaml](openapi.yaml).

## Develop

```bash
npm ci
npm run typecheck
npm test
cp .env.template .env  # fill in values (the server reads ./.env by default)
npm run build          # -> dist/server.js (single file, no node_modules needed)
node dist/server.js        # run from the folder that contains .env; exits with code 1 if .env is missing
```

## Deploy to UAT (RedHat 7.9 VM, no internet)

The VM runs the official Node 20 **docker image** (loaded from a file). Node itself is not installed on the host, so the
host's glibc 2.17 does not matter. The package contains `dist/server.js` and the production `node_modules` (pure JS only;
the packaging script fails if a native addon appears), so nothing is downloaded on the VM.
PROD uses the same steps with its own `.env` values (see [PROD differences](#prod-differences)).

### 0. Before you start

| Need | Check |
|---|---|
| UAT VM with Docker and the `docker compose` plugin, or `docker-compose` >= 1.27 | `docker --version && (docker compose version \|\| docker-compose --version)` |
| Docker starts on boot (the container restarts after a reboot) | `sudo systemctl enable --now docker` |
| VM CPU is x86_64 (the image is exported for `linux/amd64`) | `uname -m` |
| VM can reach the CIC UAT host over HTTPS | `curl -sS -o /dev/null -w '%{http_code}\n' https://internal-api-uat.tpb.vn` (any HTTP code is fine; a timeout is not) |
| Port open for the clients that call this gateway | see step 7 |
| Real values for `CIC_USERNAME`, `CIC_PASSWORD`, `CIC_SOURCE_APP_ID`, `CIC_USER_CREATE`, `CIC_USER_APPROVAL` | from the CIC team |

### 1. Build the package (on your machine, with internet)

```bash
npm ci
./scripts/package.sh --with-image     # runs typecheck + tests + build
```

Output in `release/`: `cic-gateway-<version>.tar.gz` and `.sha256`, plus the image if you used `--with-image`.
`--with-image` pulls `node:20` for `PLATFORM=linux/amd64` and saves it as `node-image.tar` **inside** the package
(about 1 GB). If you only want the app (2 MB), run `./scripts/package.sh` and ship the image once, separately, as
`node-20-linux-amd64.tar` (see step 3).

On Apple Silicon this replaces your local `node:20` with the amd64 variant. Run `docker pull node:20` to get arm64 back.

### 2. Copy to the VM

```bash
scp release/cic-gateway-<version>.tar.gz release/cic-gateway-<version>.tar.gz.sha256 <user>@<uat-vm>:/opt/
```

### 3. Load the Node image (only if it is not on the VM yet)

If the image was **not** bundled into the package:

```bash
scp release/node-20-linux-amd64.tar <user>@<uat-vm>:/opt/
ssh <user>@<uat-vm> 'docker load -i /opt/node-20-linux-amd64.tar && docker images node'
```

Expect a `node   20` line. If you bundled it with `--with-image`, `./run.sh up` loads it for you; skip this step.

### 4. Unpack

```bash
cd /opt
sha256sum -c cic-gateway-<version>.tar.gz.sha256          # must print: OK
tar xzf cic-gateway-<version>.tar.gz
cd cic-gateway-<version>
```

### 5. Configure `.env`

```bash
cp .env.template .env
chmod 600 .env
vi .env
```

Set at least these values for UAT:

| Variable | UAT value |
|---|---|
| `INBOUND_API_KEY`, `INBOUND_API_SECRET` | new random values, e.g. `openssl rand -hex 32` (give them to the calling system) |
| `CIC_BASE_URL` | `https://internal-api-uat.tpb.vn` |
| `CIC_USERNAME`, `CIC_PASSWORD` | UAT account from the CIC team |
| `CIC_TOKEN_JSON_PATH` | JSON path of the token in the `GetToken` response (see below) |
| `CIC_SOURCE_APP_ID` | `EB.IT` (confirm with the CIC team) |
| `CIC_USER_CREATE`, `CIC_USER_APPROVAL` | `srapproval` (confirm with the CIC team) |
| `BIND_ADDR` | `0.0.0.0` if clients connect directly; keep `127.0.0.1` behind a reverse proxy |
| `HOST_PORT` | port to publish, default `3000` |

**Find `CIC_TOKEN_JSON_PATH`.** The login response format is not documented. Call it once from the VM and read the token field:

```bash
curl -sS -X POST "https://internal-api-uat.tpb.vn/csi/authentication/v1/GetToken" \
  -H 'Content-Type: application/json' \
  -d '{"Username":"<CIC_USERNAME>","Password":"<CIC_PASSWORD>"}'
```

If the token is at `{"Data":{"Token":"..."}}`, the path is `Data.Token`; for `{"access_token":"..."}` it is `access_token`.
If the response also has a lifetime in seconds, set `CIC_TOKEN_EXPIRES_IN_JSON_PATH` too; otherwise `CIC_TOKEN_TTL_SECONDS` (300) is used.
Clear the shell history afterwards (`history -c`), since the command contained the password.

### 6. Start

```bash
./run.sh up
./run.sh status          # STATE should become "Up ... (healthy)" within about 40 seconds
./run.sh logs            # Ctrl+C to leave
```

`run.sh` refuses to start when `.env` is missing or still contains `CHANGE_ME`, and loads `node-image.tar` when the image
is not on the VM yet.

### 7. Open the port (only if clients connect directly)

```bash
sudo firewall-cmd --permanent --add-port=3000/tcp && sudo firewall-cmd --reload
```

Use your `HOST_PORT` instead of 3000.

### 8. Smoke test

```bash
# 1. Service is up (no credentials needed)
curl -s http://localhost:3000/health                       # {"status":"ok",...}

# 2. Key pair is enforced
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/v1/cic/query \
  -H 'Content-Type: application/json' -d '{}'               # 401

# 3. Real call through to CIC UAT (this also proves the login and the token path)
curl -s -X POST http://localhost:3000/api/v1/cic/query \
  -H 'x-api-key: <INBOUND_API_KEY>' -H 'x-api-secret: <INBOUND_API_SECRET>' -H 'Content-Type: application/json' \
  -d '{"TenKH":"Nguyễn Văn 305","CCCD_HoChieu":"010000000305","LoaiGT":1,"MaSP":"S11T"}'   # 200 with "data"
```

### 9. If something is wrong

| Symptom | Likely cause and fix |
|---|---|
| `Missing .env` or `still contains CHANGE_ME` | Finish step 5, then `./run.sh up` again |
| Container exits at once, logs say `Invalid configuration: <NAMES>` | Fix the variables named in the message (values are never printed) |
| `Image node:20 is not loaded` | Do step 3 |
| `CIC_INVALID_TOKEN_RESPONSE` (502) | `CIC_TOKEN_JSON_PATH` is wrong; re-check with the `GetToken` curl in step 5 |
| `CIC_AUTH_FAILED` (502) | CIC rejected `CIC_USERNAME` / `CIC_PASSWORD` |
| `CIC_UPSTREAM_ERROR` (502) or `CIC_TIMEOUT` (504) | VM cannot reach `CIC_BASE_URL`; check DNS, firewall and proxy |
| `401` for every call | Caller is not sending the right `x-api-key` / `x-api-secret` pair |
| Cannot reach the port from another host | `BIND_ADDR=127.0.0.1` or the firewall (step 7) |
| `Permission denied` reading mounted files with SELinux | The `z` flag relabels them; confirm with `getenforce` and check `/var/log/audit/audit.log` |

### Operate

```bash
./run.sh status | logs | restart | down
```

After editing `.env`, run `./run.sh restart`.

### Upgrade or roll back

1. Extract the new package in a **new** directory next to the old one.
2. Copy the existing config: `cp ../cic-gateway-<old>/.env .` (the file is not part of the package).
3. In the old directory run `./run.sh down`, then in the new one `./run.sh up`.
4. To roll back, run `./run.sh down` in the new directory and `./run.sh up` in the old one. Keep the previous directory until the new version is verified.

### PROD differences

Same steps, with these values in the PROD `.env`:

- `CIC_BASE_URL`: the PROD CIC host (ask the CIC team), plus PROD credentials and new key pair.
- `BIND_ADDR=127.0.0.1` and `TRUST_PROXY=1`, with a TLS reverse proxy in front. Use `TRUST_PROXY=false` if there is no proxy.
- Consider higher `MEM_LIMIT` / `RATE_LIMIT_MAX`.

## Call

```bash
curl -X POST http://localhost:3000/api/v1/cic/query \
  -H 'x-api-key: <key>' -H 'x-api-secret: <secret>' -H 'Content-Type: application/json' \
  -d '{"TenKH":"Nguyễn Văn 305","CCCD_HoChieu":"010000000305","LoaiGT":1,"MaSP":"S11T"}'

# Many subjects x several products, run in parallel
curl -X POST http://localhost:3000/api/v1/cic/query-batch \
  -H 'x-api-key: <key>' -H 'x-api-secret: <secret>' -H 'Content-Type: application/json' \
  -d '{"subjects":[
        {"idCard":"001201001234","docType":1,"fullName":"Nguyễn Văn A"},
        {"idCard":"B1234567","docType":2,"fullName":"Nguyễn Văn A"},
        {"idCard":"001201005678","docType":1,"fullName":"Trần Thị B"}
      ],"productTypes":["S11T","R11T"]}'

curl -X POST http://localhost:3000/api/v1/cic/download \
  -H 'x-api-key: <key>' -H 'x-api-secret: <secret>' -H 'Content-Type: application/json' \
  -d '{"YcIDs":["TPB260616.0014.R11T"]}' -o result.bin
```
