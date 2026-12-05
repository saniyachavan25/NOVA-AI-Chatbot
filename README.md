# NOVA AI Chatbot 🤖

An AI-powered chatbot built using React, Node.js, Express, Gemini API, and MongoDB. NOVA AI provides an interactive conversational experience with secure authentication, real-time messaging, and personalized settings.

## ✨ Features

- User Signup and Login
- Secure authentication using JWT and bcrypt
- AI-powered responses using Google Gemini API
- Real-time messaging using Socket.IO
- Conversation history stored in MongoDB
- Delete and search conversations
- Conversation categories
- Light and Dark mode
- Customizable chatbot name
- Message feedback and ratings
- Responsive user interface

## 🛠️ Technologies Used

**Frontend:** React.js, Vite, CSS  
**Backend:** Node.js, Express.js  
**Database:** MongoDB Atlas  
**AI Integration:** Google Gemini API  
**Authentication:** JWT, bcrypt  
**Real-time Communication:** Socket.IO  
**Version Control:** Git and GitHub

## 📁 Project Structure

```text
NOVA-AI-Chatbot/
├── public/
├── server/
│   ├── models/
│   │   ├── User.js
│   │   └── Conversation.js
│   └── server.js
├── src/
│   ├── assets/
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── .gitignore
├── package.json
└── README.md
```

## ⚙️ Installation and Setup

1. Clone the repository:

```bash
git clone https://github.com/saniyachavan25/NOVA-AI-Chatbot.git
```

2. Navigate to the project folder:

```bash
cd NOVA-AI-Chatbot
```

3. Install dependencies:

```bash
npm install
```

4. Create a `.env` file in the project root and configure:

```env
GEMINI_API_KEY=your_gemini_api_key
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
FRONTEND_URL=http://localhost:5173
```

5. Start the backend:

```bash
node server/server.js
```

6. Open another terminal and start the frontend:

```bash
npm run dev
```

7. Open the local URL displayed by Vite in your browser.

## 🔐 Security

- Environment variables are used for sensitive credentials.
- Passwords are hashed using bcrypt.
- JWT is used for authentication.
- API rate limiting and input validation are implemented.
- `.env` is excluded from Git using `.gitignore`.

## 👩‍💻 Developer

**Saniya Chavan**

B.Tech – Artificial Intelligence and Data Science

GitHub: saniyachavan25

---

Developed as part of the Labmentix Web Development Internship Project.