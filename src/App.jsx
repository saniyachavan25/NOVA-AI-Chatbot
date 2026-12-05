import ReactMarkdown from 'react-markdown'
import { useState, useEffect, useRef } from 'react'
import { io } from 'socket.io-client'
import './App.css'

const API_URL = 'https://nova-ai-backend-test.onrender.com'
// Current time
const getCurrentTime = () =>
  new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })

// Welcome message
const createWelcomeMessage = () => {
  const savedBotName = localStorage.getItem('novaBotName') || 'NOVA AI'

  return {
    text: `Hi! 👋 I'm ${savedBotName}. Your thoughts, your space, your AI. How can I help you today?`,
    sender: 'bot',
    time: getCurrentTime(),
  }
}

// Create conversation
const createNewConversation = () => ({
  id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
  title: 'New Conversation',
  category: 'Other',
  messages: [createWelcomeMessage()],
})

// Load conversations
const loadConversations = (userId) => {
  try {
    const saved = localStorage.getItem(`conversations_${userId}`)

    if (saved) {
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }

    const oldChat = localStorage.getItem(`chatHistory_${userId}`)

    return [{
      id: Date.now().toString(),
      title: 'My First Conversation',
      messages: oldChat ? JSON.parse(oldChat) : [createWelcomeMessage()],
    }]
  } catch {
    return [createNewConversation()]
  }
}

function App() {
  // User and token
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('user'))
    } catch {
      return null
    }
  })

  const [token, setToken] = useState(
    () => localStorage.getItem('token') || ''
  )

  // Authentication
  const [authMode, setAuthMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState('')

  // Conversations
  const [conversations, setConversations] = useState(() =>
    user ? loadConversations(user.id) : []
  )

  const [activeConversationId, setActiveConversationId] = useState(() =>
    user ? loadConversations(user.id)[0]?.id || '' : ''
  )

  const [messages, setMessages] = useState(() => {
    if (user) {
      return loadConversations(user.id)[0]?.messages || [
        createWelcomeMessage(),
      ]
    }
    return [createWelcomeMessage()]
  })

  // Chat controls
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')

  // Theme
  const [theme, setTheme] = useState(
    () => localStorage.getItem('novaTheme') || 'dark'
  )

  // Chatbot personalization
  const [botName, setBotName] = useState(
    () => localStorage.getItem('novaBotName') || 'NOVA AI'
  )
  const [nameDraft, setNameDraft] = useState(
    () => localStorage.getItem('novaBotName') || 'NOVA AI'
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const messagesEndRef = useRef(null)
  const socketRef = useRef(null)

  // Save conversation to MongoDB
  const saveConversation = async (chat) => {
    try {
      const isMongoId = /^[0-9a-fA-F]{24}$/.test(chat.id)

      const response = await fetch(`${API_URL}/api/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(isMongoId ? { conversationId: chat.id } : {}),
          title: chat.title,
          category: chat.category || 'Other',
          messages: chat.messages,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Could not save conversation.')
      }

      const savedChat = {
        ...data.conversation,
        id: data.conversation._id,
      }

      setConversations((previous) =>
        previous.map((item) =>
          item.id === chat.id ? savedChat : item
        )
      )

      if (activeConversationId === chat.id) {
        setActiveConversationId(savedChat.id)
      }

    } catch (error) {
      console.error('Save Conversation Error:', error)
    }
  }
 
  // Apply and persist theme
  useEffect(() => {
    localStorage.setItem('novaTheme', theme)
  }, [theme])

  // Persist chatbot name
  useEffect(() => {
    localStorage.setItem('novaBotName', botName)
  }, [botName])

  const openSettings = () => {
    setNameDraft(botName)
    setSettingsOpen(true)
  }

  const handleSaveSettings = (event) => {
  event.preventDefault()

  const nextName = nameDraft.trim() || 'NOVA AI'

  setBotName(nextName)
  localStorage.setItem('novaBotName', nextName)
  setNameDraft(nextName)

  // Update existing welcome messages with the new chatbot name
  const updateWelcomeMessage = (message) => {
    if (
      message.sender === 'bot' &&
      message.text?.startsWith("Hi! 👋 I'm ") &&
      message.text.includes('Your thoughts, your space, your AI.')
    ) {
      return {
        ...message,
        text: `Hi! 👋 I'm ${nextName}. Your thoughts, your space, your AI. How can I help you today?`,
      }
    }

    return message
  }

  setMessages((previous) =>
    previous.map(updateWelcomeMessage)
  )

  setConversations((previous) =>
    previous.map((chat) => ({
      ...chat,
      messages: (chat.messages || []).map(updateWelcomeMessage),
    }))
  )

  setSettingsOpen(false)
}
  // SOCKET.IO CONNECTION
useEffect(() => {
  if (!user || !token) return

  const socket = io(API_URL, {
    auth: {
      token: token,
    },
  })

  socketRef.current = socket

  socket.on('connect', () => {
    console.log('Socket.IO Connected:', socket.id)
  })

  // Receive AI response
  socket.on('chat:reply', (data) => {
    setMessages((previous) => [
      ...previous,
      {
        text: data.reply,
        sender: 'bot',
        time: getCurrentTime(),
        rating: null,
      },
    ])

    setLoading(false)
  })

  // Handle chat errors
  socket.on('chat:error', (data) => {
    setMessages((previous) => [
      ...previous,
      {
        text: data.error,
        sender: 'bot',
        time: getCurrentTime(),
        rating: null,
      },
    ])

    setLoading(false)
  })

  socket.on('connect_error', (error) => {
    console.error('Socket Connection Error:', error.message)
  })

  return () => {
    socket.disconnect()
    socketRef.current = null
  }

}, [user?.id, token])

  // Load conversations from MongoDB after login
  useEffect(() => {
    if (!user || !token) return

    const fetchConversations = async () => {
      try {
        const response = await fetch(`${API_URL}/api/conversations`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Could not load conversations.')
        }

        const savedConversations = data.conversations.map((chat) => ({
          ...chat,
          id: chat._id,
          category: chat.category || 'Other',
        }))

        if (savedConversations.length > 0) {
          setConversations(savedConversations)
          setActiveConversationId(savedConversations[0].id)
          setMessages(savedConversations[0].messages)
        } else {
          const newChat = createNewConversation()
          setConversations([newChat])
          setActiveConversationId(newChat.id)
          setMessages(newChat.messages)
        }

      } catch (error) {
        console.error('Load Conversations Error:', error)
      }
    }

    fetchConversations()
  }, [user?.id, token])

  // Update active conversation
  useEffect(() => {
    if (!user || !activeConversationId) return

    setConversations((previous) =>
      previous.map((chat) =>
        chat.id === activeConversationId
          ? { ...chat, messages }
          : chat
      )
    )
  }, [messages, activeConversationId, user?.id])

  // Automatically save active conversation to MongoDB
  useEffect(() => {
    if (!user || !token || !activeConversationId) return

    const timer = setTimeout(() => {
      const activeChat = conversations.find(
        (chat) => chat.id === activeConversationId
      )

      if (activeChat) {
        saveConversation({
          ...activeChat,
          messages,
        })
      }
    }, 1000)

    return () => clearTimeout(timer)
  }, [messages, activeConversationId, user?.id])

  // Auto scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
    })
  }, [messages, loading])

  // Login and Signup
  const handleAuth = async (e) => {
    e.preventDefault()
    setAuthError('')
    setAuthLoading(true)

    try {
      if (authMode === 'signup' && !name.trim()) {
        throw new Error('Please enter your name.')
      }

      const endpoint = authMode === 'signup' ? 'signup' : 'login'

      const body = authMode === 'signup'
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }

      const response = await fetch(
        `${API_URL}/api/auth/${endpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Authentication failed.')
      }

      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))

      setToken(data.token)
      setUser(data.user)

      setName('')
      setEmail('')
      setPassword('')

    } catch (error) {
      setAuthError(error.message)
    } finally {
      setAuthLoading(false)
    }
  }

  // Logout
  const handleLogout = () => {
    setMobileMenuOpen(false)
    localStorage.removeItem('token')
    localStorage.removeItem('user')

    setToken('')
    setUser(null)
    setConversations([])
    setActiveConversationId('')
    setMessages([createWelcomeMessage()])
    setInput('')
    setSearchQuery('')
    setCategoryFilter('All')
  }

  // New conversation
  const handleNewChat = () => {
    if (loading) return
    setMobileMenuOpen(false)

    const newChat = createNewConversation()

    setConversations((previous) => [newChat, ...previous])
    setActiveConversationId(newChat.id)
    setMessages(newChat.messages)
    setInput('')
    setSearchQuery('')
  }

  // Select conversation
  const handleSelectConversation = (chat) => {
    if (loading) return
    setMobileMenuOpen(false)

    setActiveConversationId(chat.id)
    setMessages(chat.messages)
    setInput('')
  }

  // Change the category of the active conversation
  const handleCategoryChange = (category) => {
    if (!activeConversationId) return

    const activeChat = conversations.find(
      (chat) => chat.id === activeConversationId
    )
    if (!activeChat) return

    const updatedChat = { ...activeChat, category }

    setConversations((previous) =>
      previous.map((chat) =>
        chat.id === activeConversationId ? updatedChat : chat
      )
    )

    // Save the category change immediately
    if (user && token) {
      saveConversation(updatedChat)
    }
  }

  // Delete conversation from MongoDB
  const handleDeleteConversation = async (chatId) => {
    if (loading) return

    try {
      const isMongoId = /^[0-9a-fA-F]{24}$/.test(chatId)

      if (isMongoId) {
        const response = await fetch(
          `${API_URL}/api/conversations/${chatId}`,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        )

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Could not delete conversation.')
        }
      }

      const remaining = conversations.filter(
        (chat) => chat.id !== chatId
      )

      if (remaining.length === 0) {
        const newChat = createNewConversation()

        setConversations([newChat])
        setActiveConversationId(newChat.id)
        setMessages(newChat.messages)
        return
      }

      setConversations(remaining)

      if (activeConversationId === chatId) {
        setActiveConversationId(remaining[0].id)
        setMessages(remaining[0].messages)
      }

    } catch (error) {
      console.error('Delete Conversation Error:', error)
      alert(error.message)
    }
  }

  // Clear current conversation
  const handleClearChat = () => {
    if (loading) return

    setMessages([createWelcomeMessage()])
    setInput('')
  }

  // Rate AI response and save rating to MongoDB
const handleRateMessage = async (messageIndex, rating) => {
  const updatedMessages = messages.map((message, index) =>
    index === messageIndex
      ? {
          ...message,
          rating: message.rating === rating ? null : rating,
        }
      : message
  )

  // Update frontend immediately
  setMessages(updatedMessages)

  const activeChat = conversations.find(
    (chat) => chat.id === activeConversationId
  )

  if (!activeChat) return

  try {
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(activeChat.id)

    const response = await fetch(`${API_URL}/api/conversations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...(isMongoId ? { conversationId: activeChat.id } : {}),
        title: activeChat.title,
        category: activeChat.category || 'Other',
        messages: updatedMessages,
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Could not save rating.')
    }

    const savedChat = {
      ...data.conversation,
      id: data.conversation._id,
    }

    setConversations((previous) =>
      previous.map((chat) =>
        chat.id === activeChat.id ? savedChat : chat
      )
    )

    setActiveConversationId((previous) =>
      previous === activeChat.id ? savedChat.id : previous
    )

    console.log('Rating saved successfully!')

  } catch (error) {
    console.error('Rating Save Error:', error)
  }
}

  // Send message
  // Send message using Socket.IO
const handleSend = () => {
  if (!input.trim() || loading || !user) return

  const socket = socketRef.current

  // Check Socket.IO connection
  if (!socket || !socket.connected) {
    console.error('Socket.IO is not connected.')

    alert('Connection is not ready. Please try again.')
    return
  }

  const userMessage = input.trim()

  // Add user message
  setMessages((previous) => [
    ...previous,
    {
      text: userMessage,
      sender: 'user',
      time: getCurrentTime(),
    },
  ])

  // Update conversation title
  setConversations((previous) =>
    previous.map((chat) =>
      chat.id === activeConversationId &&
      chat.title === 'New Conversation'
        ? {
            ...chat,
            title: userMessage.slice(0, 35) +
              (userMessage.length > 35 ? '...' : ''),
          }
        : chat
    )
  )

  setInput('')
  setLoading(true)

  // Send message to backend through Socket.IO
  socket.emit('chat:send', {
    message: userMessage,
  })
}

  // Search conversations by title and message content
  const filteredConversations = conversations.filter((chat) => {
    const query = searchQuery.trim().toLowerCase()
    const matchesCategory =
      categoryFilter === 'All' || (chat.category || 'Other') === categoryFilter

    if (!matchesCategory) return false
    if (!query) return true

    const title = (chat.title || '').toLowerCase()
    const titleMatch = title.includes(query)
    const messageMatch = (chat.messages || []).some((message) =>
      (message.text || '').toLowerCase().includes(query)
    )

    return titleMatch || messageMatch
  })

  // Get matching message preview
  const getMatchingSnippet = (chat) => {
    const query = searchQuery.trim().toLowerCase()

    if (!query) return ''

    const match = (chat.messages || []).find((message) =>
      (message.text || '').toLowerCase().includes(query)
    )

    if (!match) return ''

    const text = match.text || ''
    const index = text.toLowerCase().indexOf(query)

    const start = Math.max(0, index - 25)
    const end = Math.min(
      text.length,
      index + query.length + 45
    )

    return `${start > 0 ? '...' : ''}${text.slice(start, end)}${end < text.length ? '...' : ''}`
  }

  // Authentication page
  if (!user || !token) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-mark">✦</div>

          <h1>{botName}</h1>

          <p className="auth-subtitle">
            Your thoughts. Your space. Your AI.
          </p>

          <div className="auth-tabs">
            <button
              className={authMode === 'login' ? 'active' : ''}
              onClick={() => {
                setAuthMode('login')
                setAuthError('')
              }}
            >
              Login
            </button>

            <button
              className={authMode === 'signup' ? 'active' : ''}
              onClick={() => {
                setAuthMode('signup')
                setAuthError('')
              }}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleAuth} className="auth-form">
            {authMode === 'signup' && (
              <input
                type="text"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            )}

            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <div className="auth-password-wrap">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                required
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((previous) => !previous)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            {authError && (
              <p className="auth-error">{authError}</p>
            )}

            <button type="submit" disabled={authLoading}>
              {authLoading
                ? 'Please wait...'
                : authMode === 'signup'
                  ? 'Create Account'
                  : 'Login'}
            </button>
          </form>

          <p className="auth-switch">
            {authMode === 'login'
              ? "Don't have an account?"
              : 'Already have an account?'}

            <button
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'signup' : 'login')
                setAuthError('')
              }}
            >
              {authMode === 'login' ? 'Sign Up' : 'Login'}
            </button>
          </p>
        </div>
      </div>
    )
  }

  // Main application
  const activeChat = conversations.find(
    (chat) => chat.id === activeConversationId
  )

  return (
    <div className={`nova-layout ${theme}`}>

      {mobileMenuOpen && (
        <button
          type="button"
          className="mobile-menu-backdrop"
          aria-label="Close conversation menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside className={`nova-sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}>

        <div className="sidebar-brand">
          <button
            type="button"
            className="mobile-sidebar-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            ×
          </button>
          <div className="brand-title">
            <span>✦</span> {botName}
          </div>
          <p>Your personal AI space</p>
        </div>

        <button
          className="sidebar-new-chat"
          onClick={handleNewChat}
          disabled={loading}
        >
          <span>＋</span> New Conversation
        </button>

        {/* Search */}
        <div className="sidebar-search">
          <span>⌕</span>

          <input
            type="text"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          {searchQuery && (
            <button
              className="search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <div className="category-filter">
          <label htmlFor="category-filter">FILTER BY CATEGORY</label>
          <select
            id="category-filter"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="All">All categories</option>
            <option value="Study">📚 Study</option>
            <option value="Coding">💻 Coding</option>
            <option value="Work">💼 Work</option>
            <option value="Personal">🌟 Personal</option>
            <option value="Other">📁 Other</option>
          </select>
        </div>

        {/* History */}
        <div className="sidebar-history">

          <div className="history-heading">
            <span>YOUR CONVERSATIONS</span>
            <span className="history-count">
              {conversations.length}
            </span>
          </div>

          {filteredConversations.length === 0 ? (
            <p className="empty-history">
              {searchQuery
                ? 'No matching conversations found.'
                : 'Your conversations will appear here.'}
            </p>
          ) : (
            filteredConversations.map((chat) => {
              const snippet = getMatchingSnippet(chat)

              return (
                <div
                  key={chat.id}
                  className={`sidebar-chat-item ${
                    activeConversationId === chat.id ? 'active' : ''
                  }`}
                >

                  <button
                    className="sidebar-chat-title"
                    onClick={() => handleSelectConversation(chat)}
                    disabled={loading}
                  >
                    <span className="chat-item-icon">✧</span>

                    <span className="chat-title-text">
                      {chat.title}
                      <small className="chat-category-label">{chat.category || 'Other'}</small>
                      {snippet && (
                        <small className="search-match-preview">
                          {snippet}
                        </small>
                      )}
                    </span>
                  </button>

                  <button
                    className="sidebar-delete"
                    onClick={() => handleDeleteConversation(chat.id)}
                    disabled={loading}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                  >
                    ×
                  </button>

                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="sidebar-footer">

          <button
            className="theme-toggle"
            onClick={() =>
              setTheme((previous) =>
                previous === 'dark' ? 'light' : 'dark'
              )
            }
          >
            <span>{theme === 'dark' ? '☀' : '☾'}</span>
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>

          <div className="sidebar-account">
            <div className="user-avatar">
              {user.name?.charAt(0).toUpperCase() || 'U'}
            </div>

            <div className="user-details">
              <strong>{user.name}</strong>
              <small>Personal Account</small>
            </div>
          </div>

          <button
            className="sidebar-logout"
            onClick={handleLogout}
          >
            <span>↪</span> Log out
          </button>

        </div>
      </aside>

      {/* MAIN CHAT */}
      <main className="nova-main">

        {/* Topbar */}
        <header className="nova-topbar">
          <button
            type="button"
            className="mobile-menu-button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open conversation menu"
            aria-expanded={mobileMenuOpen}
          >
            ☰
          </button>
          <div className="topbar-title">
            <p className="topbar-eyebrow">
              YOUR PERSONAL AI ASSISTANT · {botName}
            </p>
            <h2>{activeChat?.title || 'New Conversation'}</h2>
          </div>

          <div className="active-category-control">
            <label htmlFor="active-chat-category">Category</label>
            <select
              id="active-chat-category"
              value={activeChat?.category || 'Other'}
              onChange={(event) => handleCategoryChange(event.target.value)}
              aria-label="Conversation category"
            >
              <option value="Study">📚 Study</option>
              <option value="Coding">💻 Coding</option>
              <option value="Work">💼 Work</option>
              <option value="Personal">🌟 Personal</option>
              <option value="Other">📁 Other</option>
            </select>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="clear-chat-btn"
              onClick={openSettings}
              aria-label="Open settings"
            >
              ⚙ Settings
            </button>

            <button
              className="clear-chat-btn"
              onClick={handleClearChat}
              disabled={loading}
            >
              Clear Chat
            </button>
          </div>
        </header>

        {/* Settings */}
        {settingsOpen && (
          <div
            className="settings-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setSettingsOpen(false)
              }
            }}
          >
            <section
              className="settings-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="settings-title"
            >
              <div className="settings-heading">
                <div>
                  <p className="topbar-eyebrow">PERSONALIZE YOUR SPACE</p>
                  <h2 id="settings-title">Settings</h2>
                </div>
                <button
                  type="button"
                  className="settings-close"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close settings"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSaveSettings}>
                <label className="settings-label" htmlFor="bot-name">
                  Chatbot name
                </label>
                <input
                  id="bot-name"
                  className="settings-input"
                  type="text"
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  maxLength={30}
                  placeholder="Enter chatbot name"
                />
                <p className="settings-help">
                  Choose a name that appears across your chat workspace.
                </p>

                <div className="settings-theme-row">
                  <div>
                    <strong>Appearance</strong>
                    <p className="settings-help">
                      Choose the look of your workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="theme-toggle"
                    onClick={() =>
                      setTheme((previous) =>
                        previous === 'dark' ? 'light' : 'dark'
                      )
                    }
                  >
                    <span>{theme === 'dark' ? '☀' : '☾'}</span>
                    {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                  </button>
                </div>

                <button type="submit" className="settings-save">
                  Save Settings
                </button>
              </form>
            </section>
          </div>
        )}

        {/* Messages */}
        <section className="chat-messages">

          {messages.map((message, index) => (
            <div
              key={`${activeConversationId}-${index}`}
              className={`message ${message.sender}`}
            >
              <div className="message-avatar">
                {message.sender === 'bot' ? '✦' : (
                  user.name?.charAt(0).toUpperCase() || 'U'
                )}
              </div>

              <div className="message-body">
                <div className="message-content">
                  {message.sender === 'bot' ? (
                    <ReactMarkdown>
                      {message.text}
                    </ReactMarkdown>
                  ) : (
                    message.text
                  )}
                </div>

                {/* AI Response Rating */}
                {message.sender === 'bot' && (
                  <div className="message-feedback">
                    <button
                      type="button"
                      className={
                        message.rating === 'helpful' ? 'selected' : ''
                      }
                      onClick={() =>
                        handleRateMessage(index, 'helpful')
                      }
                      title="Helpful"
                      aria-label="Mark response as helpful"
                    >
                      👍
                    </button>

                    <button
                      type="button"
                      className={
                        message.rating === 'not_helpful' ? 'selected' : ''
                      }
                      onClick={() =>
                        handleRateMessage(index, 'not_helpful')
                      }
                      title="Not helpful"
                      aria-label="Mark response as not helpful"
                    >
                      👎
                    </button>
                  </div>
                )}

                <span className="message-time">
                  {message.time}
                </span>
              </div>
            </div>
          ))}

          {loading && (
            <div className="message bot typing-indicator">
              <div className="message-avatar">✦</div>
              <div className="typing-dots">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </section>

        {/* Input */}
        <form
          className="chat-input-area"
          onSubmit={(e) => {
            e.preventDefault()
            handleSend()
          }}
        >
          <input
            type="text"
            placeholder={`Share your thoughts with ${botName}...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
          >
            {loading ? 'Thinking...' : 'Send ↑'}
          </button>
        </form>

        <p className="workspace-note">
          ✦ {botName} · Your thoughts. Your space. Your AI.
        </p>

      </main>
    </div>
  )
}

export default App