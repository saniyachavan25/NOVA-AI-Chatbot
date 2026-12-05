import { createServer } from "http";
import { Server } from "socket.io";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { GoogleGenerativeAI } from "@google/generative-ai";

import User from "./models/User.js";
import Conversation from "./models/Conversation.js";

dotenv.config();

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// Create HTTP server
const httpServer = createServer(app);

// Initialize Socket.IO
const io = new Server(httpServer, {
  cors: {
    origin: FRONTEND_URL,
    methods: ["GET", "POST"],
  },
});

// Core middleware
app.use(
  cors({
    origin: FRONTEND_URL,
    methods: ["GET", "POST", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "20kb" }));

// General API rate limit: 100 requests per 15 minutes per IP
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many requests. Please try again later.",
  },
});

// Authentication rate limit: 10 attempts per 15 minutes per IP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many login/signup attempts. Please try again later.",
  },
});

app.use("/api/", apiLimiter);
app.use("/api/auth", authLimiter);

// Validation helpers
const isValidEmail = (email) =>
  typeof email === "string" &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const cleanText = (value) =>
  typeof value === "string" ? value.trim() : "";

// JWT Authentication Middleware
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Access denied. Please log in.",
    });
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      error: "Access denied. Please log in.",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      error: "Invalid or expired token. Please log in again.",
    });
  }
};

// Gemini AI Setup
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const model = genAI.getGenerativeModel({
  model: "gemini-3.5-flash-lite",
});

// SOCKET.IO AUTHENTICATION
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;

  if (!token) {
    return next(new Error("Authentication required."));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    socket.data.userId = decoded.userId;
    socket.data.lastChatMessageAt = 0;

    next();
  } catch (error) {
    next(new Error("Invalid or expired token."));
  }
});

// SOCKET.IO CONNECTION
io.on("connection", (socket) => {
  console.log("User connected:", socket.data.userId);

  socket.on("chat:send", async (data) => {
    try {
      // Rate limit: 10 messages per minute per connection
      const now = Date.now();
      const previous = socket.data.chatMessageTimes || [];

      const recent = previous.filter(
        (time) => now - time < 60 * 1000
      );

      if (recent.length >= 10) {
        socket.data.chatMessageTimes = recent;

        return socket.emit("chat:error", {
          error:
            "You're sending messages too quickly. Please wait a moment.",
        });
      }

      socket.data.chatMessageTimes = [...recent, now];

      const message = cleanText(data?.message);

      if (!message) {
        return socket.emit("chat:error", {
          error: "Please enter a valid message.",
        });
      }

      if (message.length > 5000) {
        return socket.emit("chat:error", {
          error:
            "Message is too long. Please keep it under 5,000 characters.",
        });
      }

      // Generate AI response
      const result = await model.generateContent(message);
      const reply = result.response.text();

      socket.emit("chat:reply", { reply });
    } catch (error) {
      console.error("Socket Gemini Error:", error);

      socket.emit("chat:error", {
        error:
          "Something went wrong while generating the response.",
      });
    }
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.data.userId);
  });
});

// Home Route
app.get("/", (req, res) => {
  res.send("AI Chatbot Backend is running!");
});

// SIGNUP API
app.post("/api/auth/signup", async (req, res) => {
  try {
    const name = cleanText(req.body?.name);
    const email = cleanText(req.body?.email).toLowerCase();
    const password = req.body?.password;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "All fields are required.",
      });
    }

    if (name.length > 60) {
      return res.status(400).json({
        message: "Name must be 60 characters or fewer.",
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    ) {
      return res.status(400).json({
        message:
          "Password must contain between 8 and 128 characters.",
      });
    }

    // Check existing user
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered.",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
    });

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    return res.status(201).json({
      message: "Account created successfully!",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Signup Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        message: "Email is already registered.",
      });
    }

    return res.status(500).json({
      message: "Something went wrong during signup.",
    });
  }
});

// LOGIN API
app.post("/api/auth/login", async (req, res) => {
  try {
    const email = cleanText(req.body?.email).toLowerCase();
    const password = req.body?.password;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    if (
      !isValidEmail(email) ||
      typeof password !== "string" ||
      password.length > 128
    ) {
      return res.status(400).json({
        message: "Invalid email or password.",
      });
    }

    // Find user and retrieve password hash
    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    // Generate JWT
    const token = jwt.sign(
      { userId: user._id },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    return res.status(200).json({
      message: "Login successful!",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);

    return res.status(500).json({
      message: "Something went wrong during login.",
    });
  }
});

// SAVE CONVERSATION API
app.post("/api/conversations", authMiddleware, async (req, res) => {
  try {
    const {
      conversationId,
      title,
      messages,
      category,
    } = req.body || {};

    // Validate messages
    if (!Array.isArray(messages)) {
      return res.status(400).json({
        error: "Messages must be an array.",
      });
    }

    if (messages.length > 200) {
      return res.status(400).json({
        error: "A conversation cannot contain more than 200 messages.",
      });
    }

    // Validate title
    const safeTitle =
      title === undefined ? "New Conversation" : cleanText(title);

    if (!safeTitle || safeTitle.length > 100) {
      return res.status(400).json({
        error: "Conversation title must be between 1 and 100 characters.",
      });
    }

    // Validate category
    const allowedCategories = [
      "Study",
      "Coding",
      "Work",
      "Personal",
      "Other",
    ];

    const safeCategory = category || "Other";

    if (!allowedCategories.includes(safeCategory)) {
      return res.status(400).json({
        error: "Invalid conversation category.",
      });
    }

    // Validate messages individually
    const safeMessages = [];

    for (const item of messages) {
      if (
        !item ||
        typeof item !== "object" ||
        Array.isArray(item)
      ) {
        return res.status(400).json({
          error: "Invalid message format.",
        });
      }

      const text = cleanText(item.text);
      const sender = item.sender;

      const time =
        typeof item.time === "string"
          ? item.time.slice(0, 40)
          : "";

      if (!text || text.length > 10000) {
        return res.status(400).json({
          error: "Each message must contain 1 to 10,000 characters.",
        });
      }

      if (!["user", "bot", "ai"].includes(sender)) {
        return res.status(400).json({
          error: "Message sender must be user or bot.",
        });
      }

      const messageToSave = {
        text,
        sender: sender === "ai" ? "bot" : sender,
        time,
      };

      if (
        item.rating === "helpful" ||
        item.rating === "not_helpful"
      ) {
        messageToSave.rating = item.rating;
      }

      safeMessages.push(messageToSave);
    }

    let conversation;

    // Update existing conversation
    if (conversationId) {
      if (!isValidObjectId(conversationId)) {
        return res.status(400).json({
          error: "Invalid conversation ID.",
        });
      }

      conversation = await Conversation.findOneAndUpdate(
        {
          _id: conversationId,
          userId: req.user.userId,
        },
        {
          title: safeTitle,
          category: safeCategory,
          messages: safeMessages,
        },
        {
          new: true,
          runValidators: true,
        }
      );

      if (!conversation) {
        return res.status(404).json({
          error: "Conversation not found.",
        });
      }
    } else {
      // Create new conversation
      conversation = await Conversation.create({
        userId: req.user.userId,
        title: safeTitle,
        category: safeCategory,
        messages: safeMessages,
      });
    }

    return res.status(200).json({
      message: "Conversation saved successfully!",
      conversation,
    });

  } catch (error) {
    console.error("Save Conversation Error:", error);

    return res.status(500).json({
      error: "Could not save conversation.",
    });
  }
});

// Legacy HTTP CHAT API
app.post("/chat", authMiddleware, async (req, res) => {
  try {
    const message = cleanText(req.body?.message);

    if (!message) {
      return res.status(400).json({
        error: "Please enter a message.",
      });
    }

    if (message.length > 5000) {
      return res.status(400).json({
        error:
          "Message is too long. Please keep it under 5,000 characters.",
      });
    }

    const result = await model.generateContent(message);
    const reply = result.response.text();

    return res.status(200).json({ reply });
  } catch (error) {
    console.error("Gemini Error:", error);

    return res.status(500).json({
      error: "Something went wrong while generating the response.",
    });
  }
});

// GET ALL USER CONVERSATIONS API
app.get("/api/conversations", authMiddleware, async (req, res) => {
  try {
    const conversations = await Conversation.find({
      userId: req.user.userId,
    }).sort({ updatedAt: -1 });

    return res.status(200).json({
      conversations,
    });
  } catch (error) {
    console.error("Load Conversations Error:", error);

    return res.status(500).json({
      error: "Could not load conversations.",
    });
  }
});
// DELETE CONVERSATION API
app.delete("/api/conversations/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: "Invalid conversation ID.",
      });
    }

    const deletedConversation = await Conversation.findOneAndDelete({
      _id: id,
      userId: req.user.userId,
    });

    if (!deletedConversation) {
      return res.status(404).json({
        error: "Conversation not found.",
      });
    }

    return res.status(200).json({
      message: "Conversation deleted successfully.",
    });

  } catch (error) {
    console.error("Delete Conversation Error:", error);

    return res.status(500).json({
      error: "Could not delete conversation.",
    });
  }
});

// Handle malformed JSON bodies
app.use((error, req, res, next) => {
  if (
    error instanceof SyntaxError &&
    error.status === 400 &&
    "body" in error
  ) {
    return res.status(400).json({
      error: "Invalid JSON request body.",
    });
  }

  return next(error);
});

// Connect MongoDB and Start Server
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB Connected Successfully!");

    httpServer.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error(
      "MongoDB Connection Failed:",
      error.message
    );

    process.exit(1);
  });