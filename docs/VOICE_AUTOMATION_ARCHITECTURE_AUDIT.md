# E.D.I.T.H. — Full Voice Interface & Automation Architecture Audit

**Audit Date:** 2026-12-01  
**Scope:** Read-only comprehensive audit of `/run/media/robo/data/CODING/EDITH`  
**Target Version Baseline:** `v0.1.0`  
**Constraint:** No source files, dependencies, configurations, or database migrations were modified during this audit.

---

## 1. Executive Summary

E.D.I.T.H. (`v0.1.0`) has a solid core foundation for **authenticated multi-device text chat, SSE token streaming, pgvector semantic memory, and PostgreSQL `LISTEN`/`NOTIFY` WebSocket synchronization** across FastAPI, React/Vite (Web & Electron Desktop), and Expo (Mobile). However, **voice intelligence, tool-calling orchestration, and OS/browser/daily-task automation are largely unimplemented or local-only placeholders**:

- **Voice (`voice/`, Web/Desktop/Mobile):** `voice/speech_to_text/`, `voice/text_to_speech/`, and `voice/wakeword/` are empty directories (`0` files). Web and Desktop expose a single-shot browser `SpeechRecognition` mic button in `Chat.jsx` and `Dashboard.jsx` (unsupported/unwired for Electron media permissions and missing `speechSynthesis` TTS). Mobile `apps/mobile/src/services/voice.js` is an in-memory state machine stub with no native audio/speech dependencies.
- **Orchestration & Tool Calling:** `backend/services/ollama.py` and `backend/api/routes/chat.py` stream raw text via `/api/chat` (`qwen3.5:4b`) and compute embeddings via `/api/embed` (`bge-m3:latest`), with **no** `tools` schema, planner, intent router, tool registry, or verification loop.
- **Daily Tasks, Files & Automation:** Tasks, Notes, Calendar events, Notifications, and Files in `apps/desktop/src/services/userData.js`, `apps/web/src/services/userData.js`, and `apps/mobile/src/services/userData.js` are **client-local seed/CRUD stores** (`localStorage` on Web/Desktop, `expo-secure-store` on Mobile) with **zero backend tables or sync**. `FilesView.jsx` stores metadata only. **Zero** browser automation, desktop application control, reminder scheduling, or music playback integrations exist.
- **Security Posture:** Electron (`apps/desktop/electron/main.js`) enforces strong renderer isolation (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `verifyRenderer`, `safeStorage`), but lacks `session.defaultSession.setPermissionRequestHandler` and `globalShortcut`. Conversely, `Models.jsx` stores third-party LLM API keys in plaintext `localStorage` despite UI text claiming encrypted storage.

---

## 2. Existing Implementation Inventory (Exact File Paths & Line References)

### 2.1 Empty Scaffold Directories

| Path | Contents | Notes |
| :--- | :--- | :--- |
| `voice/speech_to_text/` | Empty (`0` files) | Intended local STT directory |
| `voice/text_to_speech/` | Empty (`0` files) | Intended local TTS directory |
| `voice/wakeword/` | Empty (`0` files) | Intended local wake-word directory |
| `packages/api-client/` | Empty (`0` files) | Shared API client workspace stub in `pnpm-workspace.yaml` |
| `packages/shared/` | Empty (`0` files) | Shared utilities/types workspace stub |
| `packages/ui/` | Empty (`0` files) | Shared UI workspace stub |
| `infrastructure/database/` | Empty (`0` files) | Infrastructure stub |
| `infrastructure/docker/` | Empty (`0` files) | Active Dockerfiles reside in `deploy/docker/` |
| `docs/architecture/SYSTEM_ARCHITECTURE.md` | `0` bytes | Empty doc placeholder |
| `docs/security/SECURITY_DESIGN.md` | `0` bytes | Empty doc placeholder |
| `docs/api/API_DESIGN.md` | `0` bytes | Empty doc placeholder |
| `docs/database/DATABASE_DESIGN.md` | `0` bytes | Empty doc placeholder |

### 2.2 Voice-Related Code, Settings, Permissions & UI

| Component / File | Exact Symbols & Line References | Current Behavior |
| :--- | :--- | :--- |
| `apps/mobile/src/services/voice.js` | `AudioState` (`L14-20`), `DEFAULT_VOICE_CONFIG` (`L26-33`), `wakeWordActive` (`L24`), `getVoiceConfig` (`L37-39`), `updateVoiceConfig` (`L41-44`), `getAudioState` (`L46-48`), `subscribeVoiceState` (`L50-54`), `startVoiceInput` (`L70-87`), `speakText` (`L92-103`), `stopSpeaking` (`L105-110`) | In-memory preview stub. `startVoiceInput` flips state to `listening` and returns `{ stop, cancel }` without recording or invoking callbacks. `speakText` uses `setTimeout(..., 1000)` if `autoSpeakResponse` is true. Enforces non-startup mic permission rule (`L9-11`). Config is not persisted to `storage.js`. |
| `apps/mobile/src/screens/ChatScreen.js` | `handleVoiceTrigger` (`L267-274`), Mic button (`L486-488`), Attachment button (`L470-475`) | Calls `await startVoiceInput()` without retaining `{ stop, cancel }` or passing transcript callbacks; shows `Alert.alert("Voice Assistant", ...)`. Does not call `speakText`/`stopSpeaking`. |
| `apps/mobile/src/screens/HomeScreen.js` | Mic button (`L210-217`), Attachment/Browse (`L177-198`) | Shows `Alert.alert("Voice Input", ...)` directly; does not import `voice.js`. |
| `apps/mobile/src/screens/SettingsScreen.js` | `voiceConfigState` (`L34`), `handleToggleWakeWord`/`handleToggleAutoSpeak` (`L49-59`), `"VOICE & AUDIO (PREVIEW)"` card (`L128-162`) | Interactive `Switch` toggles for `wakeWordEnabled` and `autoSpeakResponse` bound to in-memory `voice.js` state. |
| `apps/mobile/src/screens/NotificationsScreen.js` | `prefs.sound` toggle (`L373-382`) | Component-local UI toggle only; no sound playback. |
| `apps/mobile/src/tests/mobile_app.test.js` | `"Voice Subsystem"` test (`L278-306`) | Tests `AudioState` transitions (`IDLE -> LISTENING -> IDLE`) and `updateVoiceConfig` without native permissions. |
| `apps/desktop/src/components/Chat.jsx` & `apps/web/src/components/Chat.jsx` | `isListening` (`L55`), `speechRecognitionRef` (`L56`), `toggleListening` (`L301-350`), mic button (`L988-1000`), `guardianState` (`L33, L718-726`) | Byte-for-byte identical. Uses `window.SpeechRecognition \|\| window.webkitSpeechRecognition` (`continuous = false`, `interimResults = false`, `lang = "en-US"`), sets `guardianState("typing")` on start, appends final transcript to `inputMessage`. No TTS (`speechSynthesis` absent). |
| `apps/desktop/src/components/Dashboard.jsx` & `apps/web/src/components/Dashboard.jsx` | `isListening` (`L29`), `speechError` (`L30`), `speechRecognitionRef` (`L50`), `toggleListening` (`L75-129`), mic button (`L363-375`) | Byte-for-byte identical. Single-shot `SpeechRecognition` appending transcript to `promptText`. |
| `apps/desktop/src/components/Settings.jsx` | `"Voice (Preview)"` tab (`L708-751`), `soundFeedback` toggle | All voice controls are `disabled`: STT device `<select>`, TTS voice `<select>` (`British Calm`, `Hindi Neutral`), and `"Continuous Wake-Word Detection"` (`"Hey Edith"`) checkbox (`checked={false}`). |
| `apps/web/src/components/Settings.jsx` | `"Voice (Preview)"` tab (`L23, L630-657`) | Disabled STT and TTS `<select>` controls (omits wake-word checkbox). |
| `apps/desktop/src/components/GuardianEyes.jsx` & `apps/web/src/components/GuardianEyes.jsx` | `GuardianEyes` (`L7-54`), `GuardianEyes.css` (`L1-65`) | Animated visor layers (`eyesDownImg`, `eyelidsClosedImg`, `eyesFlareImg`) for `idle`, `username_focus`, `username_typing`, `password_focus`, `submitting`, `registration`. **Unused/dead component** (`App.jsx` maintains `eyeState`/`trackingOffset` but never imports `GuardianEyes`). |

### 2.3 Backend APIs, Streaming, Context, Memory & Ollama

| Component / File | Exact Symbols & Endpoints | Current Behavior |
| :--- | :--- | :--- |
| `backend/api/main.py` | `lifespan` (`L18-26`), `app` (`L28-33`), `GET /` (`L63-69`), `GET /api/v1/health` (`L72-78`) | Registers `chat_router`, `auth_router`, `memory_router`, `devices_router`, `sync_router`, `ws_router`; configures `CORSMiddleware` (`5173`, `5174`, `3000`, `CORS_ORIGINS`); starts/stops `pg_listener`. |
| `backend/api/routes/chat.py` | `POST /api/v1/chat` (`L524-730`), `POST /api/v1/chat/stream` (`L737-968`), `POST /api/v1/chat/conversations/{id}/memory-suggestion` (`L975-1176`), `POST/GET/DELETE /api/v1/chat/conversations*` (`L1183-1333`) | `stream_chat_endpoint` emits SSE (`message.started`, `message.delta`, `message.completed`, `message.error`), persists completed turns in fresh `SessionLocal()`, and queues `EVENT_MESSAGE_CREATED`. Context builder (`L571-629`, `L786-826`) loads **all** historical messages ordered chronologically (no sliding token window). |
| `backend/api/routes/chat.py` (Memory Injection) | `get_chat_memory_context` (`L459-516`), `get_memory_context` (`L249-456`), `format_memory_context` (`L223-246`), `calculate_memory_relevance` (`L183-219`) | Generates 1024-dim query vector via `generate_embedding` within `CHAT_MEMORY_TIMEOUT_SECONDS` (`5.0s`). Semantic path filters `pgvector` cosine similarity `>= 0.50` + `IMPORTANCE_BOOST`, caps at `5` items / `3000` chars; falls back to lexical scoring over latest 200 active memories (`>= 0.12`). Acquires `acquire_user_memory_lock` to increment `usage_count`. Wraps JSON in injection-resistant delimiters. |
| `backend/services/ollama.py` | `OLLAMA_BASE_URL` (`L12`), `OLLAMA_MODEL` (`L17`), `OLLAMA_EMBED_MODEL` (`L18`), `generate_json` (`L28-123`), `generate_embedding` (`L126-208`), `stream_chat` (`L211-267`) | Hardcodes `http://127.0.0.1:11434`, `qwen3.5:4b`, `bge-m3:latest` (no env overrides in `ollama.py` despite `docker-compose.yml` setting `OLLAMA_BASE_URL`). Calls `/api/chat` and `/api/embed`. **No `/api/tags` endpoint helper and no `tools` / `tool_calls` support.** |
| `backend/api/routes/auth.py` & `auth_dependencies.py` | `/api/v1/auth/{register,login,refresh,logout,sessions}` (`auth.py:178-469`), `get_current_user` (`auth_dependencies.py:22-94`) | Argon2 password hashing (`pwdlib`), HS256 access JWT (`15m`, `sid` session check), rotated SHA-256 refresh tokens (`30d`, `with_for_update()`). Requires `JWT_SECRET` `>= 32` chars. |
| `backend/api/routes/memory.py` | `/api/v1/memory/*` (`L232-2625`) | Full CRUD, duplicate/conflict detection, keyword/semantic/hybrid search (`pgvector`), JSON/CSV export, preview/confirm import, cleanup review, AI analysis (`generate_json`), and consolidation/restore. |
| `backend/api/routes/devices.py` & `sync.py` | `/api/v1/devices*`, `/api/v1/sync{,/state,/pull,/push}` | Registers/revokes `UserDevice`, cursor-based pull/push LWW sync for `conversations`, `messages`, `memories`, `settings`, `devices`, and `SyncTombstone`. |
| `backend/api/ws/router.py` & `connection_manager.py` | `WS /api/v1/ws/sync`, `ConnectionManager` | First-message auth (`5.0s` timeout) checking JWT + `UserSession` + unrevoked `UserDevice`; `60s` heartbeat timeout; max `10` conns/user, `3` conns/device, `4096`-byte frame limit, `2000`-item `event_id` dedup cache. |
| `backend/services/event_bus.py`, `pg_listener.py`, `memory_lock.py` | `queue_sync_event`, `publish_sync_event`, `PostgreSQLNotificationListener`, `acquire_user_memory_lock` | Transactional after-commit `NOTIFY edith_sync_events` listener thread bridging events to `ConnectionManager`. Advisory xact lock (`0x45444954`) per `user_id`. |
| `backend/database/models.py` & `connection.py` | `User`, `Conversation`, `Message`, `UserSession`, `UserDevice`, `UserSettings`, `SyncTombstone`, `UserMemory`, `MemoryEmbedding` | `9` PostgreSQL tables (+ Alembic chain of `7` migrations in `backend/database/migrations/versions/`). **No** tables for tasks, notes, calendar events, reminders, notifications, or tool/automation audit logs. |

### 2.4 Desktop Electron Architecture, Web & Mobile Clients

| Layer / File | Exact Findings |
| :--- | :--- |
| **Electron Security** (`apps/desktop/electron/main.js:40-50,404-421`, `preload.js:4-51`) | `BrowserWindow` runs `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `frame: false`. All `12` `ipcMain.handle` channels call `verifyRenderer(event)` (trusting `http://127.0.0.1:5173` or `file://`). Secrets (`auth-session.dat`, `active-conversation.dat`, `device-id.dat`) use `safeStorage.encryptStringAsync` + `0o600` atomic writes. `setWindowOpenHandler` permits `shell.openExternal` only for `http://`/`https://` and denies popup windows. **Missing:** `session.defaultSession.setPermissionRequestHandler`, `globalShortcut`, `dialog`/file IPC, OS/shell automation IPC, and `close`-to-tray handler. |
| **Desktop Packaging** (`apps/desktop/package.json:10-44`) | Electron `^45.3.3`, `electron-builder` `^26.18.0`, Vite `^8.3.8`, React `^19.3.1`. Only `win` (`nsis`, `x64`) is configured; **no `linux` or `mac` build targets**. |
| **Web Client** (`apps/web/src/`) | Vite `^8.3.8`, React `^19.3.1`. `api.js` persists refresh session in `sessionStorage` (`edith_web_session`); `sync.js` persists `device_id` and offline queue in `localStorage`. |
| **Models UI** (`apps/desktop/src/components/Models.jsx`, `apps/web/src/components/Models.jsx`) | Queries Ollama `GET /api/tags` directly from client. Saves `edith_ollama_url`, `edith_gen_params`, and `edith_provider_keys` (`openai`, `anthropic`, `openrouter`, `groq`) in **plaintext `localStorage`** (desktop `Models.jsx:395` inaccurately displays `"Key saved in encrypted local storage"`). Neither selected model nor temperature in `Models.jsx`/`Chat.jsx` is passed to `api.js` (`ChatRequest` only accepts `{ message, conversation_id }`). |
| **Daily Tasks, Notes, Calendar, Files, Notifications** (`apps/{desktop,web}/src/services/userData.js`, `apps/mobile/src/services/userData.js`) | `TasksView`, `NotesView`, `CalendarView`, `NotificationsModal`, and `FilesView` (and mobile equivalents `TasksScreen`, `NotesScreen`, `CalendarScreen`, `NotificationsScreen`) read/write **local-only seeded JSON** (`localStorage` on Desktop/Web; `expo-secure-store` on Mobile). None sync via `/api/v1/sync`. `FilesView.jsx` stores `{ id, name, size, type, uploadedAt }` metadata only; `Chat.jsx:370-372` only prepends `[Attached File: ...]` text without uploading file bytes. `CalendarView.jsx:708` `"Join Meeting"` opens `alert(...)`. |
| **Search** (`apps/{desktop,web}/src/components/SearchModal.jsx`) | Client-side search across backend `getConversations()`, `getMemories()`, and local `getTasks()`, `getNotes()`. |
| **Mobile Config & Native** (`apps/mobile/package.json`, `app.json`, `AndroidManifest.xml`, `MainActivity.kt`, `MainApplication.kt`, `App.js`, `sync.js`) | Expo `58.0.26`, React `19.3.0`, RN `0.88.1`, `expo-secure-store` `58.0.3`, `expo-status-bar` `58.0.5`. Zero audio/speech/notification/file/netinfo packages. `app.json` has no `plugins`, no iOS `infoPlist` (`NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription`), and Android `permissions: ["INTERNET", "ACCESS_NETWORK_STATE"]` only (no `RECORD_AUDIO`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE_MICROPHONE`). `autolinking.json` links only `"expo"`. `initMobileSyncLifecycle()` (`sync.js:451-473`) syncs on `AppState` `"active"` with no background tasks. |

---

## 3. Feature Classification Matrix

| Capability / Subsystem | Status | Evidence / Rationale |
| :--- | :---: | :--- |
| User Auth, JWT Rotation & Device Binding | **WORKING** | `backend/api/routes/auth.py`, `devices.py`, Electron `safeStorage`, Mobile `expo-secure-store` |
| SSE Token Streaming Chat (`qwen3.5:4b`) | **WORKING** | `backend/api/routes/chat.py` (`/stream`), `backend/services/ollama.py` (`stream_chat`) |
| Semantic Memory (`pgvector` + `bge-m3:latest`) | **WORKING** | `backend/api/routes/memory.py`, `chat.py` (`get_memory_context`), `MemoryEmbedding` |
| Multi-Device Real-Time Sync (`WS` + `NOTIFY`) | **WORKING** | `backend/services/event_bus.py`, `pg_listener.py`, `ws/router.py`, client `sync.js` |
| Electron Renderer Isolation & System Tray | **WORKING** | `apps/desktop/electron/main.js` (`sandbox: true`, `contextIsolation: true`, `Tray`) |
| Web / Desktop Speech-to-Text Input | **PARTIAL** | `Chat.jsx` & `Dashboard.jsx` use browser `SpeechRecognition`; fails/unwired in Electron (missing `setPermissionRequestHandler` + Google speech key dependency), no streaming partial UI, no wake-word/VAD |
| Voice Settings & Guardian Visual States | **PARTIAL** | `Chat.jsx` (`guardianState`) works for text; `GuardianEyes.jsx` is dead code; Desktop/Web `Settings.jsx` voice controls are `disabled`; Mobile `SettingsScreen.js` toggles in-memory state only |
| Model Selection & External Provider Keys | **PARTIAL** | `Models.jsx` probes `/api/tags`, but `ChatRequest` ignores selected model/temperature and keys are saved in plaintext `localStorage` |
| Daily Tasks, Notes, Calendar, Notifications | **PARTIAL** | Rich local UIs (`TasksView`, `NotesView`, `CalendarView`, `NotificationsModal`, mobile screens), but **client-local only** with zero backend DB/sync or reminder triggers |
| Mobile Voice Subsystem | **PLACEHOLDER** | `apps/mobile/src/services/voice.js` (in-memory state + `setTimeout` TTS stub), `HomeScreen.js`/`ChatScreen.js` `Alert.alert` |
| File Management & Chat Attachments | **PLACEHOLDER** | `FilesView.jsx` stores filename/size metadata in `localStorage`; attachments prepend text metadata only; mobile `📎` shows `Alert.alert` |
| Local STT / TTS / Wake-Word Engines (`voice/`) | **MISSING** | `voice/{speech_to_text,text_to_speech,wakeword}` are empty; no audio/speech packages in `requirements.txt` or `package.json` |
| Assistant Orchestrator, Intent & Tool Calling | **MISSING** | No planner, tool registry, `tools` payload in `ollama.py`, or verification loop |
| Computer / OS Automation & Global Hotkey | **MISSING** | No `globalShortcut`, app launcher, window manager, filesystem tool, or input automation |
| Browser Automation Adapter | **MISSING** | No Playwright/Puppeteer/CDP integration anywhere in the repo |
| Reminders / Push Notifications / Music Control | **MISSING** | No backend scheduler/push/cron, no CalDAV/calendar sync, no MPRIS/WinRT/media controls |

---

## 4. Current Architecture Diagram

```mermaid
flowchart TD
    subgraph Clients["Existing Clients"]
        WEB["Web Client (Vite + React)<br/>Chat.jsx / Dashboard.jsx (Web Speech API)<br/>localStorage: Tasks/Notes/Cal/Files/Keys"]
        DESK["Desktop Client (Electron 45)<br/>Renderer: Same React UI + SpeechRecognition<br/>Main: safeStorage + Tray + 12 IPC Channels<br/>No media permission handler / No OS tools"]
        MOB["Mobile Client (Expo SDK 58)<br/>voice.js (In-Memory Stub)<br/>SecureStore: Session + Local Tasks/Notes/Cal"]
    end

    subgraph Backend["FastAPI Backend (backend/api/main.py)"]
        AUTH["Auth & Devices<br/>/api/v1/auth, /api/v1/devices"]
        CHAT["Chat & SSE Stream<br/>/api/v1/chat/stream"]
        MEM["Memory CRUD & Search<br/>/api/v1/memory"]
        SYNC["Sync REST + WS<br/>/api/v1/sync, /api/v1/ws/sync"]
        BUS["event_bus.py + pg_listener.py<br/>PostgreSQL LISTEN/NOTIFY"]
    end

    subgraph Infra["Local Infrastructure"]
        PG["PostgreSQL + pgvector<br/>9 Tables (Users, Chats, Memories, Sync)<br/>No Tasks/Notes/Calendar/Tools Tables"]
        OL["Local Ollama (127.0.0.1:11434)<br/>/api/chat (qwen3.5:4b)<br/>/api/embed (bge-m3:latest)"]
        VOICE_DIR["voice/ (Empty Directories)<br/>stt/ tts/ wakeword/"]
    end

    WEB -->|"HTTPS + SSE + WS"| Backend
    DESK -->|"HTTPS + SSE + WS"| Backend
    MOB -->|"HTTPS + SSE + WS"| Backend
    CHAT -->|"stream_chat / generate_json"| OL
    CHAT -->|"generate_embedding"| OL
    MEM -->|"generate_embedding / generate_json"| OL
    AUTH --> PG
    CHAT --> PG
    MEM --> PG
    SYNC --> PG
    BUS <-->|"NOTIFY edith_sync_events"| PG
```

---

## 5. Proposed Target Architecture

### 5.1 Design Principles
1. **Local-First & Zero Paid Dependencies:** Run STT, TTS, VAD, and optional Wake-Word locally on the backend host or desktop/mobile device without cloud APIs.
2. **Preserve Existing Core:** Reuse `/api/v1/chat/stream`, `Conversation`/`Message`, `UserMemory`/`MemoryEmbedding`, `UserDevice`/`UserSession`, and `event_bus.py` WebSocket broadcasting.
3. **Explicit Consent & Default-Off Mic:** Microphone capture begins only on explicit user action (or explicit user opt-in to wake-word mode with clear visual indicator).
4. **Adapter Isolation & Risk Tiering:** Platform-specific OS, browser, and daily-task actions sit behind strict interfaces gated by `Permission and Safety Manager`.

### 5.2 Target System Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientEdge["Client Edge Layer (Web / Desktop / Mobile)"]
        VIM["Voice Input Manager<br/>(Push-to-Talk, VAD, Audio Capture)"]
        WW["Optional Wake-Word Engine<br/>(Default OFF; OpenWakeWord / Native)"]
        ASM["Audio State Manager<br/>(IDLE -> LISTENING -> PROCESSING -> SPEAKING -> EXECUTING)"]
        UI["Unified UI + Guardian State<br/>(Mic Toggle, Waveform, Confirmation Modal)"]
        PERM_UI["Client Permission & Confirm UI<br/>(OS Mic Prompt + Action Approval Prompt)"]
    end

    subgraph VoicePlane["Voice Processing Plane (Local-First)"]
        STT["Speech-to-Text Engine<br/>(Backend faster-whisper / Mobile Native)"]
        TTS["Text-to-Speech Engine<br/>(Backend Piper / Client Playback / Mobile Native)"]
    end

    subgraph Orchestration["Central Assistant Core (FastAPI Backend)"]
        ORCH["Central Assistant Orchestrator<br/>(Voice + Text Turn Lifecycle)"]
        ICU["Intent & Context Understanding<br/>(Ollama qwen3.5:4b + Memory Context + Active Device)"]
        TPE["Task Planning & Execution Engine<br/>(ReAct / Bounded Tool-Call Loop)"]
        VER["Task Verification & Error Recovery<br/>(Post-Action Checks, Retries, Rollback/Fallback)"]
        PSM["Permission & Safety Manager<br/>(4-Tier Policy, Allowlists, User Approval Token)"]
        REG["Tool / Plugin Registry<br/>(JSON Schemas, Risk Tier, Target Device Routing)"]
    end

    subgraph Adapters["Modular Execution Adapters"]
        DTA["Daily Tasks Adapter<br/>(Tasks, Notes, Calendar, Reminders, Notifications)"]
        BAA["Browser Automation Adapter<br/>(Playwright Worker / Domain Allowlist)"]
        CAA["Computer Automation Adapter<br/>(Electron/Local Daemon: Linux/Windows OS Adapters)"]
    end

    subgraph ExistingCore["Preserved E.D.I.T.H. Core"]
        CHAT_CORE["Chat & SSE Stream<br/>(/api/v1/chat/stream + tool/audio events)"]
        MEM_CORE["Semantic Memory<br/>(pgvector + BGE-M3)"]
        SYNC_CORE["Sync & Event Bus<br/>(PG NOTIFY + /api/v1/ws/sync)"]
        OL_CORE["Ollama Runtime<br/>(qwen3.5:4b / bge-m3:latest)"]
    end

    WW -->|"Wake Trigger (if enabled)"| VIM
    VIM <--> ASM
    UI <--> ASM
    VIM -->|"PCM/Opus Chunks"| STT
    STT -->|"Transcript + Confidence"| ORCH
    ORCH <--> ICU
    ICU <-->|"Retrieve/Inject Memories"| MEM_CORE
    ICU <-->|"Tools + Chat"| OL_CORE
    ORCH --> TPE
    TPE <--> REG
    TPE --> PSM
    PSM -->|"Requires Tier 2/3 Approval"| PERM_UI
    PERM_UI -->|"Signed Approval"| PSM
    REG --> DTA
    REG --> BAA
    REG -->|"WS Command to Target Desktop"| CAA
    DTA --> SYNC_CORE
    BAA --> VER
    CAA --> VER
    DTA --> VER
    VER -->|"Verified Result / Retry"| TPE
    ORCH -->|"Persist Turn + Emit SSE"| CHAT_CORE
    ORCH -->|"Final Spoken Summary"| TTS
    TTS -->|"Audio Stream + Barge-In Stop"| ASM
```

### 5.3 End-to-End Voice & Action Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant VIM as Voice Input Manager / AudioState
    participant STT as Local STT (faster-whisper)
    participant ORCH as Central Orchestrator
    participant LLM as Ollama (qwen3.5:4b)
    participant PSM as Permission & Safety Mgr
    participant ADP as Target Adapter (Daily/Browser/OS)
    participant VER as Verifier
    participant TTS as Local TTS (Piper)

    U->>VIM: Click Mic (or Opt-in Wake Word)
    VIM->>VIM: Check/Request OS Mic Permission (lazy)
    VIM->>STT: Stream audio frames (VAD end-of-speech)
    STT-->>ORCH: Transcript ("Schedule standup and open docs")
    ORCH->>LLM: System prompt + PG Memories + Tool Schemas
    LLM-->>ORCH: Tool call plan (create_event, browser.open_url)
    ORCH->>PSM: Evaluate risk tier per tool call
    alt Tier 2/3 Sensitive Action
        PSM-->>U: Prompt explicit confirmation in UI
        U-->>PSM: Approve / Deny
    end
    PSM->>ADP: Execute authorized action
    ADP-->>VER: Raw outcome + DOM/OS/DB state
    VER-->>ORCH: Verified result (or retry/fallback)
    ORCH->>ORCH: Persist Message & Sync via PG NOTIFY
    ORCH->>TTS: Synthesize concise spoken confirmation
    TTS-->>U: Play audio (cancellable via barge-in)
```

### 5.4 Component Specifications (14 Target Modules)

1. **Voice Input Manager:** Manages lazy OS mic permission acquisition, WebAudio/Electron `AudioWorklet` (16 kHz mono PCM16/Opus), Silero VAD end-of-utterance detection, and barge-in interruption of active TTS.
2. **Speech-to-Text Engine:** Backend service under `voice/speech_to_text/` running `faster-whisper` (`small`/`base` multilingual for English/Hindi/Hinglish matching `SYSTEM_PROMPT` in `chat.py:74`), exposed via authenticated `WS /api/v1/voice/stt` or `POST /api/v1/voice/transcribe`. Mobile can use native on-device speech (`expo-speech-recognition`) when offline or stream audio to the backend STT endpoint.
3. **Text-to-Speech Engine:** Backend service under `voice/text_to_speech/` running `piper-tts` (ONNX local voices matching the `Settings.jsx` British English and Hindi Neutral options), streaming sentence-chunked WAV/Opus audio back to Web/Desktop/Mobile, with `expo-speech` / `speechSynthesis` as zero-latency offline fallback.
4. **Optional Wake-Word Engine:** Placed in `voice/wakeword/` using `openwakeword` (custom `"Hey Edith"` ONNX model), strictly **disabled by default** (`wakeWordEnabled: false`), running only while explicitly enabled by the user with a persistent visual listening badge and tray status.
5. **Central Assistant Orchestrator:** Coordinates voice/text ingress, persists user & assistant messages into `Conversation`/`Message` (zero duplication of `chat.py`), streams SSE events (`message.started`, `message.delta`, plus new `tool.requested`, `tool.approval_required`, `tool.completed`, `voice.audio_ready`), and triggers `TTS`.
6. **Intent and Context Understanding:** Combines `get_chat_memory_context()` (`chat.py:459`), recent conversation history (adding a configurable sliding context window to fix the current unbounded history query), active device capabilities (`UserDevice.platform`, `client_type`), and Ollama structured/tool output.
7. **Task Planning and Execution:** Bounded multi-step loop (`max_steps = 5`, total timeout budget) calling Ollama `/api/chat` with `tools` definitions (or structured JSON fallback if a chosen local model lacks native tool-calling support).
8. **Tool/Plugin Registry:** Typed Pydantic tool definitions with `name`, `description`, `input_schema`, `risk_tier` (`0` read-only, `1` local-create/safe, `2` external/state-modifying, `3` destructive/privileged), `supported_platforms`, and `verify_fn`.
9. **Computer Automation Adapter:** Split behind a strict capability interface routed over authenticated WebSocket to the active desktop `UserDevice`:
   - *Desktop Host Agent (Electron Main + hardened helper):* App launch via allowlisted `.desktop` / Start Menu entries, media playback control (`playerctl` / MPRIS on Linux, WinRT/media keys on Windows), and sandboxed workspace file operations (`dialog.showOpenDialog` / explicit user-granted root directories only).
10. **Browser Automation Adapter:** Isolated headless/headed Playwright worker process on the backend/desktop host (never inside the Electron app `BrowserWindow`), operating on a user-approved domain allowlist with read-only inspection vs. form-submit/navigation confirmation gates.
11. **Daily Tasks Adapter:** Promotes Tasks, Notes, Calendar Events, Reminders, and Notifications from client-only `userData.js` into PostgreSQL tables synced via `/api/v1/sync` and `pg_listener.py`, with a lightweight backend APScheduler/asyncio reminder dispatcher pushing WebSocket/mobile notifications.
12. **Audio State Manager:** Unified state machine (`IDLE`, `WAKE_ARMED`, `LISTENING`, `PROCESSING`, `EXECUTING_TOOL`, `AWAITING_CONFIRMATION`, `SPEAKING`, `ERROR`) synchronized with `GuardianEyes` / `chat-guardian-stage` animations across Web, Desktop, and Mobile.
13. **Permission and Safety Manager:** Enforces least privilege, command/domain/path allowlists, signed short-lived approval tokens bound to `(user_id, device_id, tool_call_hash)`, and never passes secrets or `.env` variables into prompts or tool contexts.
14. **Task Verification and Error Recovery:** Every mutating tool returns structured `{ ok, evidence, rollback_hint }`; verifies post-conditions (e.g., DB row exists, target URL loaded, expected file written, app process active), retries transient failures with backoff, and falls back to explicit honest reporting (`chat.py:77`: *"Never claim to have performed actions you have not performed"*).

---

## 6. Platform Compatibility Matrix

| Capability | Linux Desktop (Electron) | Windows Desktop (Electron) | Web Client (Browser) | Android (Expo) | iOS (Expo) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mic Audio Capture** | Supported (PipeWire/PulseAudio; needs `setPermissionRequestHandler`) | Supported (WASAPI; needs `setPermissionRequestHandler`) | Supported (`getUserMedia` over HTTPS/`localhost`) | Supported (`RECORD_AUDIO` + runtime prompt) | Supported (`NSMicrophoneUsageDescription` + `AVAudioSession`) |
| **Local/Offline STT** | Backend `faster-whisper` via WS/HTTP | Backend `faster-whisper` via WS/HTTP | Backend `faster-whisper` via WS/HTTP (`MediaRecorder`/AudioWorklet) | On-device `expo-speech-recognition` or Backend `faster-whisper` | On-device SFSpeechRecognizer (`expo-speech-recognition`) or Backend `faster-whisper` |
| **Local/Offline TTS** | Backend `piper` audio stream | Backend `piper` audio stream | Backend `piper` audio stream / `speechSynthesis` fallback | `expo-speech` / Backend `piper` audio | `expo-speech` / Backend `piper` audio |
| **Wake-Word ("Hey Edith")** | Opt-in local (`openwakeword`) | Opt-in local (`openwakeword`) | Tab-active only (browser restricts background mic) | Foreground or Foreground Service (`microphone` type, API 34+) | Foreground / Audio background mode (strict Apple review) |
| **Global Hotkey** | X11: `globalShortcut`; Wayland: Portal/compositor binding limitation | Supported (`globalShortcut` in `main.js`) | Not supported (tab focus only) | N/A (Hardware assistant/widget trigger) | N/A (Siri Shortcuts / App Intents) |
| **App Launch / OS Control** | Allowlisted XDG `.desktop` / `xdg-open`; Wayland restricts synthetic input | Allowlisted apps / PowerShell / UIA; blocked in sandboxed renderer | **Blocked by browser sandbox** | Limited to Android Intents / Deep Links | Limited to URL schemes / App Intents (strict sandbox) |
| **File Management** | Explicit Electron `dialog` / user-granted folders | Explicit Electron `dialog` / user-granted folders | File System Access API (Chrome/Edge) or upload to backend | `expo-document-picker` + `expo-file-system` | `expo-document-picker` + `expo-file-system` (app sandbox) |
| **Browser Automation** | Backend/Desktop Playwright (Chromium) | Backend/Desktop Playwright (Chromium) | Backend Playwright only (cannot drive user's browser tabs directly) | Backend Playwright + deep link handoff | Backend Playwright + deep link handoff |
| **Media / Music Control** | D-Bus MPRIS (`playerctl`) | Windows Media Session / media keys | Not supported for external apps | MediaSession / Audio focus only | `MPMusicPlayerController` / limited |
| **Secure Token Storage** | `safeStorage` (needs `gnome-keyring`/`kwallet`/Secret Service) | `safeStorage` (Windows DPAPI) | `sessionStorage` + short-lived JWT (volatile) | `expo-secure-store` (Android Keystore) | `expo-secure-store` (iOS Keychain) |
| **Packaging / Build Status** | Missing `linux` target in `apps/desktop/package.json` | Verified (`EDITH-Setup-0.1.0.exe`) | Verified (`apps/web/dist/`) | **Blocked locally** (JDK 27 / missing SDK / EAS unauthenticated) | **Blocked locally** (requires macOS/Xcode or EAS login) |

---

## 7. Recommended Technology Choices & Trade-Offs

All recommendations prioritize **local/offline execution, open-source licensing, and zero paid subscriptions**:

| Subsystem | Recommended Choice | Reasons | Trade-Offs & Alternatives |
| :--- | :--- | :--- | :--- |
| **STT** | `faster-whisper` (CTranslate2, `small` or `base` quantized INT8) on backend + `silero-vad` | High accuracy across **English, Hindi, and Hinglish** (matching `SYSTEM_PROMPT`); 4x faster than reference Whisper; runs offline on CPU or CUDA; single engine serves Web, Desktop, and Mobile. | Adds ~150–500 MB model download & RAM usage; CPU latency ~0.5–1.5s per utterance. Alternative: `whisper.cpp` / `pywhispercpp` (lower RAM, slightly less ecosystem tooling in Python) or `Vosk` (faster streaming, weaker Hinglish accuracy). |
| **Mobile Offline STT** | `expo-speech-recognition` (with backend `faster-whisper` fallback) | Uses Android/iOS native on-device speech APIs without heavy bundled C++ models inside the APK/IPA. | Requires Expo Dev Client / native prebuild (won't run in stock Expo Go). |
| **TTS** | `piper-tts` (ONNX) on backend + WebAudio / `expo-av` (or `expo-audio`) playback | Ultra-fast local neural TTS (real-time even on CPU), supports British English (`en_GB`) and Hindi (`hi_IN`) voices matching `Settings.jsx`, zero cloud cost. | Less expressive than cloud neural voices; requires ~60 MB per voice model. Alternative: `kokoro-onnx` (higher quality English, fewer languages) or `expo-speech` / `window.speechSynthesis` (robotic OS voices, zero server load). |
| **Wake Word** | `openwakeword` (ONNX) + `silero-vad` | Apache 2.0, fully local, custom `"Hey Edith"` phrase without Picovoice Porcupine license keys or telemetry. | Custom wake-word accuracy requires tuning/training samples; continuous mic loop still consumes battery on mobile. |
| **LLM Tool Calling** | Preserve Ollama `/api/chat` with `qwen3.5:4b` (`tools` schema + JSON fallback parser) | Preserves existing model stack and hardware footprint; supports local privacy. | 4B parameter models can misfire on complex multi-tool plans; requires strict Pydantic schema validation, low temperature (`0.1–0.2`) during planning, and deterministic verification. |
| **Browser Automation** | Python `playwright` (Chromium) running as an isolated backend worker | Reliable DOM/accessibility-tree selectors, built-in auto-wait, screenshot/DOM verification, runs cleanly on Linux and Windows. | Headless/isolated profile lacks user's logged-in cookies unless user explicitly launches a dedicated persistent EDITH profile; ~300 MB Chromium binary. |
| **Desktop OS Control** | OS-specific adapters behind Electron IPC / local Python helper (`dbus`/`playerctl`/`xdotool` or `ydotool` on Linux; `pywinauto`/PowerShell on Windows) | Keeps OS-specific quirks isolated; preserves Electron `sandbox: true` on the renderer. | Wayland (common on modern Linux) blocks global X11 key/window inspection (`xdotool`) and requires compositor portals or `ydotool`/MPRIS. |

---

## 8. Security & Permission Considerations

1. **Fix Existing Credential Hygiene (`Models.jsx`):** Both `apps/desktop/src/components/Models.jsx` and `apps/web/src/components/Models.jsx` store external LLM API keys in plaintext `localStorage` (`edith_provider_keys`), while desktop UI line `395` claims encrypted storage. Any future LLM provider keys must be stored encrypted on the backend (or via Electron `safeStorage`) and never readable in Web `localStorage`.
2. **Electron Media & IPC Hardening (`apps/desktop/electron/main.js`):**
   - Add `session.defaultSession.setPermissionRequestHandler` and `setPermissionCheckHandler` allowing `media` (`audio`) **only** for `DEV_SERVER_URL` / `file://` origins and **only** after explicit user intent.
   - Keep `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and `verifyRenderer(event)`.
   - Never expose raw shell execution (`exec("...")`) over IPC; expose narrow, schema-validated, allowlisted action channels (e.g., `edith:os:launch-allowlisted-app`, `edith:os:pick-directory`).
3. **Microphone & Wake-Word Privacy:**
   - Default `wakeWordEnabled: false`, `autoSpeakResponse: false`.
   - Zero microphone access or audio permission requests on app startup (preserving the rule in `apps/mobile/src/services/voice.js:9-11`).
   - Display unambiguous visual state (`LISTENING` vs `WAKE_ARMED`) and a one-click mute/kill switch.
4. **Tiered Action Authorization Model:**
   - **Tier 0 (Read-Only):** Query tasks/notes/calendar/memory, read browser page title/summary, check system status -> Auto-allowed.
   - **Tier 1 (Reversible Local Create):** Create task/note/reminder, copy text, open allowlisted URL -> Allowed with undo/notification.
   - **Tier 2 (External / State-Changing):** Navigate arbitrary URL, launch/close desktop apps, modify existing files, toggle system audio/media -> Explicit confirmation (voice/UI) or user-configured allowlist.
   - **Tier 3 (Destructive / Credentialed):** Delete files/data, submit web forms/logins/purchases, run system commands -> Mandatory interactive visual confirmation button + short-lived approval token (never voice-only approval to prevent audio replay/injection).
5. **Prompt Injection Defense Across Voice, Files & Browser:**
   - `chat.py:223-246` already wraps retrieved memories in untrusted-data delimiters. Extend the exact same untrusted-content boundary to **browser DOM/scraped text, attached file contents, and STT transcripts** so hostile web pages cannot trigger Tier 2/3 tool calls.
6. **Mobile Native Permissions:**
   - Add Android `RECORD_AUDIO` (and `POST_NOTIFICATIONS` for reminders) in `app.json` / `AndroidManifest.xml`, requesting `RECORD_AUDIO` only when the user taps mic or enables voice settings.
   - Add iOS `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription` to `app.json` `expo.ios.infoPlist`.

---

## 9. Dependency Installation Requirements (For Implementation Phases — Not Installed Now)

### 9.1 Backend Python (`backend/requirements.txt`)
- **Voice STT/VAD/TTS/Wake-Word:** `faster-whisper`, `silero-vad` (or `onnxruntime` + `numpy`), `piper-tts` (or `piper-onnx`), `openwakeword`, `av` / `soundfile` (audio decoding).
- **Browser & Scheduling:** `playwright` (plus `playwright install chromium`), `apscheduler` (reminder scheduling).
- **Linux/Windows Desktop Helper (optional local daemon or Electron bridge):** `dbus-next` / `pulsectl` (Linux), `pywinauto` / `winsdk` (Windows).

### 9.2 System / OS Packages (Linux Host)
- `ffmpeg` (audio container/resampling for web `webm`/`opus` -> `pcm16`), `libsndfile1`, `portaudio19-dev` (if local mic capture on backend/desktop helper is used), `playerctl` (MPRIS media control), `libsecret-1-0` / `gnome-keyring` (required for Electron `safeStorage` on Linux).

### 9.3 Desktop (`apps/desktop/package.json`) & Web (`apps/web/package.json`)
- AudioWorklet / WAV/Opus encoding uses built-in Web Audio API + `MediaRecorder` (zero extra npm dependencies required unless adding dedicated VAD/recorder helpers like `@ricky0123/vad-web`).
- Add `linux` target (`AppImage`, `deb`) to `apps/desktop/package.json` `build` config for Linux desktop packaging.

### 9.4 Mobile (`apps/mobile/package.json`)
- `expo-av` or `expo-audio` (audio recording/playback compatible with Expo SDK 58 — note verify SDK 58 compatibility before pinning), `expo-speech` (offline TTS), `expo-speech-recognition` (on-device STT), `expo-notifications` (task/calendar reminders), `expo-document-picker` & `expo-file-system` (real file attachments).
- Requires regenerating/updating native projects (`npx expo prebuild`) after adding plugins/permissions.

---

## 10. Phased Implementation Roadmap

### Phase 1 — Unified Data Sync & Security Hygiene (Foundation)
1. Add PostgreSQL models + Alembic migrations for `Task`, `Note`, `CalendarEvent`, `Notification`, and `ToolExecutionAuditLog`, exposing REST CRUD + `/api/v1/sync` + `event_bus.py` events.
2. Migrate `userData.js` (Web, Desktop, Mobile) from local-only storage to backend-synced storage with offline queue support.
3. Remove plaintext API key storage from `Models.jsx`; wire `selectedModel` and generation parameters safely through `ChatRequest` / `UserSettings`.
4. Add Electron `session.defaultSession.setPermissionRequestHandler` for mic requests and add `linux` build target to `apps/desktop/package.json`.

### Phase 2 — Local Voice Pipeline (STT, TTS, Audio State)
1. Implement backend `voice/speech_to_text/` (`faster-whisper` + `silero-vad`) and `voice/text_to_speech/` (`piper-tts`) exposed via authenticated `/api/v1/voice/*` endpoints.
2. Build shared `AudioStateManager` and `VoiceInputManager` across Web/Desktop (replacing one-shot `SpeechRecognition`) and replace the stub in `apps/mobile/src/services/voice.js` with real Expo audio/speech bindings + lazy permissions.
3. Enable `Settings.jsx` Voice tab controls (mic device, British/Hindi TTS voice, auto-speak) backed by `UserSettings`, and connect `AudioState` to `GuardianEyes` / `chat-guardian-stage`.

### Phase 3 — Assistant Orchestrator, Tool Registry & Daily Tasks Automation
1. Add `tools` / structured-action support to `backend/services/ollama.py` and build the `Central Assistant Orchestrator`, `Tool Registry`, `Permission & Safety Manager`, and `Task Verification` loop inside `chat.py` / new `backend/services/orchestrator.py` (preserving existing SSE + memory context + sliding conversation window).
2. Implement `DailyTasksAdapter` tools (create/complete/list tasks, notes, calendar events, and timed reminders via `apscheduler` + WebSocket/`expo-notifications`).

### Phase 4 — Browser & Computer Automation Adapters
1. Implement `BrowserAutomationAdapter` (Playwright isolated worker with domain allowlist, read/summarize/search, and Tier 2/3 visual confirmation for navigation/forms).
2. Implement `ComputerAutomationAdapter` over authenticated WebSocket to the active Desktop `UserDevice` + Electron IPC (allowlisted app launch, media playback control, explicit-directory file ops, global push-to-talk shortcut).

### Phase 5 — Optional Wake-Word & Continuous Hands-Free Mode
1. Implement opt-in `openwakeword` (`"Hey Edith"`) in `voice/wakeword/` (Desktop/Backend, default `OFF`) with barge-in cancellation, hardware mic indicator, and battery-aware mobile foreground mode.

---

## 11. Testing & Acceptance Criteria

| Phase | Verification & Acceptance Criteria |
| :--- | :--- |
| **Core Preservation** | Existing Pytest suite (`tests/`), Web (`10/10`), Desktop (`6/6`), and Mobile (`10/10`) test suites continue to pass with zero regressions on auth, SSE chat, pgvector memory, and WS sync. |
| **Permissions & Privacy** | Cold-start tests verify `navigator.mediaDevices.getUserMedia` and OS mic prompts are **never** invoked on launch; mic stream closes immediately on stop/cancel; `wakeWordEnabled` defaults to `false`. |
| **Voice Round-Trip** | Audio fixtures (English, Hindi, Hinglish) transcribe via local STT -> stream LLM response -> synthesize local TTS audio with barge-in cancellation `< 300ms` on user interruption. |
| **Safety & Verification** | Automated tests confirm Tier 3 actions (file delete, form submit, shell/app action) fail closed without a valid `(user_id, device_id, tool_call_hash)` approval token; prompt-injection strings inside memory/DOM/files cannot invoke mutating tools; failed tool calls never report false success. |
| **Cross-Platform Sync** | Voice-created tasks/notes/events on Mobile appear on Desktop/Web via `/api/v1/ws/sync` within `2s`. |

---

## 12. Dependencies & Blockers

1. **Mobile Native Build Toolchain Blocker (`docs/PLATFORM_COMPATIBILITY.md:68-82`, `docs/RELEASE_NOTES.md:22-24`):** Local Android APK/AAB compilation is blocked by JDK 27 vs. JDK 17/21 AGP requirement and missing Android SDK (`platforms;android-34`, `build-tools;34.0.0`); local iOS builds require macOS/Xcode; EAS cloud builds are blocked pending `eas login`. Adding native voice libraries (`expo-speech-recognition`, `expo-av`, `expo-notifications`) requires resolving this build toolchain (cannot run in stock Expo Go).
2. **PostgreSQL Setup on Host:** Fresh Linux PostgreSQL 18 instances require `edith_user`, `edith_db`, `pgvector`, and migrations/dump restoration before backend sync/memory tests run.
3. **4B Local Model Tool-Calling Reliability:** `qwen3.5:4b` is lightweight for local hardware; multi-step planning accuracy must be benchmarked against Ollama native `tools` vs. constrained JSON schemas before enabling multi-step OS/browser automation.
4. **Linux Wayland Input/Hotkey Restrictions:** Wayland sessions restrict global hotkeys and cross-window synthetic input compared to Windows/X11; Linux desktop automation must prioritize D-Bus/MPRIS, XDG portals, and backend Playwright rather than X11-only tools.
5. **Electron Linux Packaging Missing:** `apps/desktop/package.json` currently defines only `win` (`nsis`) targets; Linux Electron distribution requires adding `linux` (`AppImage`/`deb`) configuration and validating `libsecret`/`gnome-keyring` for `safeStorage`.
6. **Hardware/Model Footprint:** Running `qwen3.5:4b` + `bge-m3:latest` + `faster-whisper` + `piper` + Chromium Playwright concurrently requires adequate RAM (recommended `16 GB+`) or sequential model unloading (`keep_alive`) on constrained hosts.
