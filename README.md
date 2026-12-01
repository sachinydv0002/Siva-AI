<div align="center">

# ✨ SIVA AI

### Your AI. Your Conversations. Your Intelligence.

**A modern full-stack AI assistant for conversations, interview preparation, file analysis, memory, and voice interaction.**

<br>

<a href="https://siva-ai-one.vercel.app/">
  <img src="https://img.shields.io/badge/🚀%20LIVE%20DEMO-6C63FF?style=for-the-badge&labelColor=18181B" alt="Live Demo">
</a>
&nbsp;
<a href="https://github.com/sachinydv0002/Siva-AI">
  <img src="https://img.shields.io/badge/⭐%20GITHUB-18181B?style=for-the-badge&logo=github&logoColor=white" alt="GitHub">
</a>

<br><br>

<img src="https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React">
<img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript">
<img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
<img src="https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
<img src="https://img.shields.io/badge/Gemini-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini">
<img src="https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB">
<img src="https://img.shields.io/badge/Clerk-6C47FF?style=flat-square" alt="Clerk">
<img src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel">

<br><br>

<a href="https://siva-ai-one.vercel.app/">
  <strong>🌐 Open Siva AI →</strong>
</a>

</div>

---

## 🧠 What is Siva AI?

**Siva AI** is a full-stack AI assistant built to provide a personalized, modern and interactive AI experience.

It combines:

- ⚛️ **React** for the frontend
- ⚡ **FastAPI** for the backend
- ✨ **Google Gemini** for AI
- 🍃 **MongoDB** for persistent data
- 🔐 **Clerk** for authentication
- 🎙️ **Browser Voice APIs** for voice interaction

Siva AI currently provides two core experiences:

| 💬 General AI | 🎯 Interview Mode |
|---|---|
| Everyday AI conversations | AI-powered interview practice |
| Coding & debugging | Voice-based interaction |
| Learning & problem solving | Camera + microphone |
| File & document analysis | Conversational follow-ups |
| Chat history & memory | Real-time interview experience |

---

# ✨ Features

## 🤖 General AI

A powerful conversational workspace for everyday AI tasks.

- 💬 Natural AI conversations
- ⚡ Streaming responses
- 🧠 Context-aware conversations
- 💻 Coding & debugging
- 📚 Learning & explanations
- 🧩 Problem solving
- 📎 File analysis
- 💾 Persistent chat history
- 🗂️ Chat management
- 📱 Responsive desktop & mobile UI

---

## 🎯 AI Interview Mode

A dedicated interview environment designed to feel closer to a real interview.

### 🎤 Voice Interaction

- Candidate speech recognition
- AI text-to-speech
- Two-way voice conversation
- Voice session controls
- Interview transcript synchronization
- Browser-based speech APIs

### 📹 Interview Workspace

- 🤖 AI interviewer interface
- 📹 Candidate camera preview
- 🎤 Microphone controls
- 🔊 Speaker controls
- 📷 Camera controls
- ▶️ Start interview
- ⏹️ End interview
- 💬 Conversational follow-up questions
- 🗣️ Natural conversational opening before interview questions
- 📝 Text that follows Siva's speech as it is spoken
- 📊 AI-generated performance dashboard with answer-by-answer feedback
- 💾 Saved interview reports and interview history
- 📱 Responsive mobile interview layout

```text
                 🎯 INTERVIEW MODE

        ┌──────────────────────────┐
        │       🤖 Siva AI         │
        │      AI Interviewer      │
        └────────────┬─────────────┘
                     │
              🎤 Voice + AI
                     │
                     ▼
        ┌──────────────────────────┐
        │      👤 Candidate        │
        │     📹 Camera            │
        │     🎤 Microphone        │
        └──────────────────────────┘
```

---

## 💬 Landing Page Feedback

The landing page includes a feedback form for general feedback, bug reports, feature
requests, Interview Mode feedback, and other comments. Submissions are stored privately
in MongoDB; there is no public feedback-list endpoint.

---

## 📎 File & Document Analysis

Siva AI can process uploaded files directly inside conversations.

### Supported Files

| Category | Formats |
|---|---|
| 🖼️ Images | PNG · JPEG · WebP · BMP |
| 📄 Documents | PDF · DOCX · TXT |
| 📊 Spreadsheets | CSV · XLS · XLSX |

### Capabilities

- Multiple file uploads
- File previews
- File validation
- Image understanding
- PDF analysis
- DOCX extraction
- Spreadsheet processing
- Gemini multimodal processing
- Temporary file processing
- No permanent upload storage

Files work across the **landing page, normal chat and Interview Mode**.

---

## 🧠 Memory & Conversation History

Siva AI separates **chat history** from **saved memory**.

### 💬 Chat History

- Recent conversations
- Persistent messages
- Chat-specific context
- Rename conversations
- Delete conversations
- New Chat workflow

### 🧠 Saved Memory

A separate memory layer for storing useful information that can make future conversations more personalized and context-aware.

---

## 🔐 Authentication & Privacy

Siva AI uses **Clerk** for authentication and account management.

The application is designed around user-specific data and protected backend services.

- 🔐 Clerk authentication
- 👤 User-specific data
- 🔑 Backend-managed API secrets
- 🛡️ Request validation
- 🌐 CORS configuration
- 📎 Temporary file processing
- 🚫 No sensitive credentials in frontend code

---

# 🎨 Modern UI / UX

Siva AI is designed as a **premium dark AI interface** rather than a traditional chatbot.

### Design Language

- 🌑 Dark-first interface
- ✨ Glassmorphism
- 🪟 Glass-style panels
- 🎞️ Smooth animations
- 💬 Modern chat composer
- 🧭 Adaptive navigation
- 📱 Mobile-first considerations
- ⌨️ Keyboard-aware interactions
- 🎙️ Interactive voice UI
- 📹 Dedicated interview workspace
- 🖱️ Responsive desktop experience

The interface follows a consistent visual language across the landing page, chat, memory, settings and interview experience.

---

# 🏗️ Architecture

```mermaid
flowchart LR

    U([👤 User])

    F[⚛️ React Frontend]

    C[🔐 Clerk]

    B[⚡ FastAPI]

    G[✨ Google Gemini]

    M[(🍃 MongoDB)]

    A[📎 Attachment Processing]

    V[🎙️ Voice APIs]

    U <--> F

    F <--> C
    F <--> B

    B <--> G
    B <--> M

    F --> A
    A --> B

    F <--> V
```

---

# 🔄 How Siva AI Works

### 💬 AI Conversation

```text
User
  ↓
React UI
  ↓
FastAPI
  ↓
Conversation Context
  ↓
Google Gemini
  ↓
Streaming Response
  ↓
Siva AI UI
```

### 📎 File Analysis

```text
File
 ↓
Frontend Validation
 ↓
FastAPI
 ↓
File Processing
 ↓
Google Gemini
 ↓
AI Understanding
 ↓
Response
```

### 🎯 Interview

```text
Candidate
    ↓
🎤 Voice + 📹 Camera
    ↓
Interview Session
    ↓
FastAPI
    ↓
Google Gemini
    ↓
AI Interviewer
    ↓
💬 Text + 🔊 Speech
    ↓
Candidate
```

---

# 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| ⚛️ Frontend | React |
| 🟨 Language | JavaScript |
| 🎨 Styling | CSS |
| 🐍 Backend | Python |
| ⚡ API | FastAPI |
| 🚀 Server | Uvicorn |
| ✨ AI | Google Gemini |
| 🍃 Database | MongoDB |
| 🔐 Authentication | Clerk |
| 📎 File Uploads | python-multipart |
| 📄 Documents | python-docx |
| 📊 Spreadsheets | openpyxl · xlrd |
| 🖼️ Images | Pillow |
| 🌐 HTTP | HTTPX |
| ▲ Deployment | Vercel |

---

# 📦 Backend Dependencies

```text
fastapi
uvicorn[standard]
python-multipart
python-dotenv
httpx
motor
pymongo
clerk-backend-api
pydantic
google-genai
python-docx
openpyxl
xlrd
Pillow
```

---

# 📂 Project Structure

```text
Siva-AI/
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── routes/
│   │   ├── services/
│   │   └── ...
│   │
│   ├── requirements.txt
│   └── .env
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── ...
│   │
│   ├── package.json
│   └── index.html
│
├── .gitignore
└── README.md
```

---

# 🌐 Live Demo

<div align="center">

<a href="https://siva-ai-one.vercel.app/">
  <img src="https://img.shields.io/badge/🚀%20TRY%20SIVA%20AI-6C63FF?style=for-the-badge&labelColor=18181B" alt="Try Siva AI">
</a>

<br><br>

<a href="https://siva-ai-one.vercel.app/">
  <strong>https://siva-ai-one.vercel.app/</strong>
</a>

</div>

---

# 🗺️ Roadmap

Siva AI is actively evolving toward a complete AI workspace.

### 🔮 Next

- 🧠 Advanced conversation intelligence
- 📚 Personalized study plans
- 💻 Code execution playground
- 🌐 Web search with citations
- 🎙️ Advanced real-time voice interaction
- 📝 Canvas / document workspace
- 🔍 Smarter conversation retrieval

### 🚀 Long-Term Vision

```text
        AI Assistant
             ↓
    Personalized Context
             ↓
       Interview Coach
             ↓
     Learning Assistant
             ↓
        AI Workspace
```

---

# 🤝 Contributing

Contributions, ideas and improvements are welcome.

If you find a bug or have a feature idea, feel free to open an **Issue** or submit a **Pull Request**.

---

# 👨‍💻 Developer

<div align="center">

### Sachin Kumar

**BTech CSE · Full-Stack Developer · AI Enthusiast**

<br>

<a href="https://github.com/sachinydv0002/">
  <img src="https://img.shields.io/badge/GitHub-sachinydv0002-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub">
</a>
&nbsp;
<a href="https://www.youtube.com/@Sachinydv0002-sde">
  <img src="https://img.shields.io/badge/YouTube-Growth_with_Sachin-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube">
</a>

<br><br>

**Building Siva AI with React, FastAPI, Google Gemini and MongoDB.**

</div>

---

<div align="center">

# 💜 Siva AI

### Your conversations. Your context. Your AI.

<br>

<a href="https://siva-ai-one.vercel.app/">
  <img src="https://img.shields.io/badge/🚀%20LAUNCH%20SIVA%20AI-6C63FF?style=for-the-badge&labelColor=18181B" alt="Launch Siva AI">
</a>

<br><br>

⭐ **If you like Siva AI, consider giving the repository a star.**

<br>

<sub>Designed and developed by Sachin Kumar.</sub>

</div>
