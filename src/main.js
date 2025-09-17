// Flow AI Chat - Main Application
class FlowAIChat {
    constructor() {
        this.currentProvider = localStorage.getItem('flowai-provider') || 'openai';
        this.isStreaming = false;
        this.messageHistory = [];
        this.apiKeys = this.loadApiKeys();

        this.init();
    }

    init() {
        this.elements = {
            messagesContainer: document.getElementById('messages'),
            messageInput: document.getElementById('messageInput'),
            sendButton: document.getElementById('sendButton'),
            providerSelect: document.getElementById('providerSelect')
        };

        this.bindEvents();
        this.elements.providerSelect.value = this.currentProvider;
    }

    bindEvents() {
        // Send button
        this.elements.sendButton.addEventListener('click', () => this.sendMessage());

        // Enter key handling
        this.elements.messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                if (e.shiftKey) {
                    return; // Allow line break
                } else {
                    e.preventDefault();
                    this.sendMessage();
                }
            }
        });

        // Auto-resize textarea
        this.elements.messageInput.addEventListener('input', (e) => {
            this.adjustTextareaHeight(e.target);
        });

        // Provider change
        this.elements.providerSelect.addEventListener('change', (e) => {
            this.currentProvider = e.target.value;
            localStorage.setItem('flowai-provider', this.currentProvider);
        });
    }

    loadApiKeys() {
        try {
            const keys = localStorage.getItem('flowai-api-keys');
            return keys ? JSON.parse(keys) : { openai: '', anthropic: '', gemini: '' };
        } catch {
            return { openai: '', anthropic: '', gemini: '' };
        }
    }

    saveApiKeys() {
        localStorage.setItem('flowai-api-keys', JSON.stringify(this.apiKeys));
    }

    setApiKey(provider, key) {
        this.apiKeys[provider] = key;
        this.saveApiKeys();
        console.log(`✅ ${provider.toUpperCase()} API key saved successfully!`);
    }

    async sendMessage() {
        const message = this.elements.messageInput.value.trim();
        if (!message || this.isStreaming) return;

        const apiKey = this.apiKeys[this.currentProvider];
        if (!apiKey) {
            this.showError(`Please set your ${this.currentProvider.toUpperCase()} API key first. Use: window.setApiKey('${this.currentProvider}', 'your-key-here')`);
            return;
        }

        // Clear input
        this.elements.messageInput.value = '';
        this.adjustTextareaHeight(this.elements.messageInput);

        // Add user message
        this.addMessage('user', message);

        // Show typing indicator
        const typingIndicator = this.showTypingIndicator();

        try {
            this.isStreaming = true;
            this.updateSendButton(true);

            await this.streamResponse(message, typingIndicator);

        } catch (error) {
            console.error('Error:', error);
            this.removeTypingIndicator(typingIndicator);
            this.showError(`Failed to get response: ${error.message}`);
        } finally {
            this.isStreaming = false;
            this.updateSendButton(false);
        }
    }

    async streamResponse(userMessage, typingIndicator) {
        const apiKey = this.apiKeys[this.currentProvider];
        const messages = [...this.messageHistory, { role: 'user', content: userMessage }];

        let assistantMessageDiv = null;
        let contentDiv = null;
        let accumulatedContent = '';

        const { endpoint, headers, body } = this.getApiConfig(messages, apiKey);

        const response = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value);
                const lines = chunk.split('\n').filter(line => line.trim() !== '');

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const data = line.slice(6);
                        if (data === '[DONE]') continue;

                        try {
                            const parsed = JSON.parse(data);
                            let content = this.extractContent(parsed);

                            if (content) {
                                accumulatedContent += content;

                                // Create message div on first content
                                if (!assistantMessageDiv) {
                                    this.removeTypingIndicator(typingIndicator);
                                    assistantMessageDiv = this.addMessage('assistant', '', true);
                                    contentDiv = assistantMessageDiv.querySelector('.message-content');
                                }

                                // Update content
                                contentDiv.innerHTML = this.formatContent(accumulatedContent);
                                this.scrollToBottom();
                            }
                        } catch (e) {
                            console.warn('Failed to parse chunk:', data);
                        }
                    }
                }
            }
        } finally {
            reader.releaseLock();

            if (assistantMessageDiv) {
                // Final formatting
                contentDiv.innerHTML = this.formatContent(accumulatedContent);

                // Store in message history
                this.messageHistory.push(
                    { role: 'user', content: userMessage },
                    { role: 'assistant', content: accumulatedContent }
                );

                // Keep only last 10 messages
                if (this.messageHistory.length > 20) {
                    this.messageHistory = this.messageHistory.slice(-20);
                }
            } else {
                this.removeTypingIndicator(typingIndicator);
                throw new Error('No response received from AI service');
            }
        }
    }

    getApiConfig(messages, apiKey) {
        if (this.currentProvider === 'openai') {
            return {
                endpoint: 'https://api.openai.com/v1/chat/completions',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: {
                    model: 'gpt-4',
                    messages: messages,
                    stream: true,
                    max_tokens: 2000,
                    temperature: 0.7
                }
            };
        } else if (this.currentProvider === 'anthropic') {
            // Convert messages for Anthropic format
            const systemMessage = messages.find(m => m.role === 'system');
            const userMessages = messages.filter(m => m.role !== 'system');

            return {
                endpoint: 'https://api.anthropic.com/v1/messages',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01'
                },
                body: {
                    model: 'claude-3-5-sonnet-20241022',
                    messages: userMessages,
                    system: systemMessage?.content,
                    stream: true,
                    max_tokens: 2000
                }
            };
        } else if (this.currentProvider === 'gemini') {
            return {
                endpoint: `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:streamGenerateContent?key=${apiKey}`,
                headers: {
                    'Content-Type': 'application/json'
                },
                body: {
                    contents: [
                        {
                            parts: [
                                {
                                    text: messages.map(m => `${m.role}: ${m.content}`).join('\n\n')
                                }
                            ]
                        }
                    ],
                    generationConfig: {
                        temperature: 0.7,
                        topK: 40,
                        topP: 0.95,
                        maxOutputTokens: 2000
                    },
                    safetySettings: [
                        {
                            category: "HARM_CATEGORY_HARASSMENT",
                            threshold: "BLOCK_MEDIUM_AND_ABOVE"
                        },
                        {
                            category: "HARM_CATEGORY_HATE_SPEECH",
                            threshold: "BLOCK_MEDIUM_AND_ABOVE"
                        },
                        {
                            category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
                            threshold: "BLOCK_MEDIUM_AND_ABOVE"
                        },
                        {
                            category: "HARM_CATEGORY_DANGEROUS_CONTENT",
                            threshold: "BLOCK_MEDIUM_AND_ABOVE"
                        }
                    ]
                }
            };
        }
    }

    extractContent(parsed) {
        if (this.currentProvider === 'openai') {
            return parsed.choices?.[0]?.delta?.content || '';
        } else if (this.currentProvider === 'anthropic') {
            if (parsed.type === 'content_block_delta') {
                return parsed.delta?.text || '';
            }
        } else if (this.currentProvider === 'gemini') {
            if (parsed.candidates?.[0]?.content?.parts?.[0]?.text) {
                return parsed.candidates[0].content.parts[0].text;
            }
        }
        return '';
    }

    formatContent(text) {
        // Basic markdown formatting
        return text
            // Code blocks
            .replace(/```(\w+)?\n([\s\S]*?)```/g, (match, lang, code) => {
                return `<pre><code>${this.escapeHtml(code.trim())}</code></pre>`;
            })
            // Inline code
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            // Bold
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            // Italic
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            // Line breaks
            .replace(/\n/g, '<br>');
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    addMessage(role, content, isStreaming = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;

        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';

        if (content) {
            if (role === 'assistant') {
                contentDiv.innerHTML = this.formatContent(content);
            } else {
                contentDiv.textContent = content;
            }
        }

        messageDiv.appendChild(contentDiv);
        this.elements.messagesContainer.appendChild(messageDiv);

        this.scrollToBottom();
        return messageDiv;
    }

    showTypingIndicator() {
        const typingDiv = document.createElement('div');
        typingDiv.className = 'message assistant typing';
        typingDiv.innerHTML = `
            <div class="message-content">
                <div class="typing-indicator">
                    <span>AI is thinking</span>
                    <div class="typing-dots">
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                    </div>
                </div>
            </div>
        `;

        this.elements.messagesContainer.appendChild(typingDiv);
        this.scrollToBottom();
        return typingDiv;
    }

    removeTypingIndicator(typingDiv) {
        if (typingDiv && typingDiv.parentNode) {
            typingDiv.parentNode.removeChild(typingDiv);
        }
    }

    showError(message) {
        const errorDiv = document.createElement('div');
        errorDiv.className = 'error-message';
        errorDiv.innerHTML = `
            <span>❌</span>
            <span>${message}</span>
        `;

        this.elements.messagesContainer.appendChild(errorDiv);
        this.scrollToBottom();

        // Auto-remove after 10 seconds
        setTimeout(() => {
            if (errorDiv.parentNode) {
                errorDiv.remove();
            }
        }, 10000);
    }

    updateSendButton(isLoading) {
        if (isLoading) {
            this.elements.sendButton.disabled = true;
            this.elements.sendButton.textContent = '...';
        } else {
            this.elements.sendButton.disabled = false;
            this.elements.sendButton.textContent = '→';
        }
    }

    adjustTextareaHeight(textarea) {
        textarea.style.height = 'auto';
        const newHeight = Math.min(Math.max(textarea.scrollHeight, 56), 200);
        textarea.style.height = newHeight + 'px';
    }

    scrollToBottom() {
        const container = this.elements.messagesContainer;
        container.scrollTop = container.scrollHeight;
    }

    // Public API for setting keys
    clearChat() {
        this.messageHistory = [];
        const messages = this.elements.messagesContainer;
        const firstMessage = messages.firstElementChild;
        messages.innerHTML = '';
        if (firstMessage) {
            messages.appendChild(firstMessage);
        }
    }

    exportChat() {
        const data = {
            timestamp: new Date().toISOString(),
            provider: this.currentProvider,
            messages: this.messageHistory
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `flow-ai-chat-${new Date().toISOString().split('T')[0]}.json`;
        a.click();

        URL.revokeObjectURL(url);
    }
}

// Initialize the chat application
document.addEventListener('DOMContentLoaded', () => {
    const chat = new FlowAIChat();

    // Make chat and setApiKey globally available
    window.chat = chat;
    window.setApiKey = (provider, key) => chat.setApiKey(provider, key);

    console.log('🤖 Flow AI Chat initialized!');
    console.log('📝 Set API keys with:');
    console.log('   window.setApiKey("openai", "your-key")');
    console.log('   window.setApiKey("anthropic", "your-key")');
    console.log('   window.setApiKey("gemini", "your-key")');
    console.log('🧹 Clear chat with: window.chat.clearChat()');
    console.log('💾 Export chat with: window.chat.exportChat()');
});

// Handle errors gracefully
window.addEventListener('error', (event) => {
    console.error('Application error:', event.error);
});

window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled promise rejection:', event.reason);
});