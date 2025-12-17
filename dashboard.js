// =====================================================
// GLOBAL VARIABLES
// =====================================================
let currentUserId = parseInt(document.body.dataset.userId);
let currentUsername = document.body.dataset.username;
let currentContact = null;
let currentGroup = null;
let socket = null;
let contacts = [];
let groups = [];
let typingTimeout = null;
let selectedFile = null;
let starredMessageIds = new Set();

// =====================================================
// UTILITY FUNCTIONS
// =====================================================
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 86400000) {
        return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } else if (diff < 604800000) {
        return date.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    } else {
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function showAlert(message, type = 'info') {
    const container = document.getElementById('alertContainer');
    const alertId = 'alert-' + Date.now();
    
    const alertHtml = `
        <div id="${alertId}" class="alert alert-${type} alert-dismissible fade show" role="alert">
            ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>
    `;
    
    container.insertAdjacentHTML('beforeend', alertHtml);
    
    setTimeout(() => {
        const alert = document.getElementById(alertId);
        if (alert) alert.remove();
    }, 5000);
}

function scrollToBottom() {
    const container = document.getElementById('chatMessages');
    if (container) {
        container.scrollTop = container.scrollHeight;
    }
}

// =====================================================
// INITIALIZATION
// =====================================================
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Dashboard initialized');
    console.log('Current user:', currentUserId, currentUsername);
    
    connectSocket();
    loadContacts();
    loadGroups();
    loadStarredMessageIds();
    setupEventListeners();
    setupFileUpload();
    setupTabSwitching();
    setupClickOutsideHandler();
});

function setupTabSwitching() {
    document.querySelectorAll('[data-bs-toggle="tab"]').forEach(tab => {
        tab.addEventListener('shown.bs.tab', (e) => {
            if (e.target.getAttribute('href') === '#contacts-tab') {
                document.getElementById('contactsList').classList.remove('d-none');
                document.getElementById('groupsList').classList.add('d-none');
            } else {
                document.getElementById('contactsList').classList.add('d-none');
                document.getElementById('groupsList').classList.remove('d-none');
            }
        });
    });
}



// =====================================================
// MESSAGE CREATION WITH EMOJI REACTIONS
// =====================================================
function createMessageElement(msg, isGroup) {
    const isMine = msg.sender_id === currentUserId;
    const time = formatTime(msg.timestamp);
    const isStarred = starredMessageIds.has(msg.msg_id);
    const menuId = `menu-${msg.msg_id}`;
    
    let attachmentHtml = '';
    if (msg.attachment_path) {
        attachmentHtml = createAttachmentHtml(msg, isMine);
    }
    
    // Emoji reactions HTML - UPDATED
    let reactionsHtml = '';
    if (msg.reactions && msg.reactions.length > 0) {
        reactionsHtml = '<div class="message-reactions">';
        msg.reactions.forEach(reaction => {
            const userIds = reaction.user_ids ? reaction.user_ids.split(',').map(id => parseInt(id)) : [];
            const isMyReaction = userIds.includes(currentUserId);
            const count = reaction.count || 1;
            
            reactionsHtml += `
                <button class="reaction-bubble ${isMyReaction ? 'my-reaction' : ''}" 
                        onclick="toggleReaction(${msg.msg_id}, '${reaction.emoji}')"
                        title="${count} reaction${count > 1 ? 's' : ''}">
                    <span class="emoji">${reaction.emoji}</span>
                    ${count > 1 ? `<span class="count">${count}</span>` : ''}
                </button>
            `;
        });
        reactionsHtml += '</div>';
    } else {
        reactionsHtml = '<div class="message-reactions"></div>';
    }
    
    return `
        <div class="message ${isMine ? 'mine' : 'theirs'}" data-msg-id="${msg.msg_id}">
            <div class="message-wrapper">
                <button class="message-menu-btn" onclick="toggleMessageMenu(${msg.msg_id}, event)" type="button">
                    <i class="fas fa-ellipsis-v"></i>
                </button>
                
                <div class="message-menu" id="${menuId}">
                    <button class="message-menu-item" onclick="showEmojiPickerForMessage(${msg.msg_id}, event)" type="button">
                        <i class="far fa-smile"></i>
                        <span>React</span>
                    </button>
                    <button class="message-menu-item" onclick="toggleStarMessage(${msg.msg_id}, event)" type="button">
                        <i class="${isStarred ? 'fas' : 'far'} fa-star"></i>
                        <span>${isStarred ? 'Unstar' : 'Star'}</span>
                    </button>
                    ${isMine ? `
                        <button class="message-menu-item" onclick="editMessage(${msg.msg_id}); closeAllMenus();" type="button">
                            <i class="fas fa-edit"></i>
                            <span>Edit</span>
                        </button>
                        <button class="message-menu-item danger" onclick="deleteMessage(${msg.msg_id}); closeAllMenus();" type="button">
                            <i class="fas fa-trash"></i>
                            <span>Delete</span>
                        </button>
                    ` : `
                        <button class="message-menu-item danger" onclick="deleteMessage(${msg.msg_id}); closeAllMenus();" type="button">
                            <i class="fas fa-trash"></i>
                            <span>Delete for me</span>
                        </button>
                    `}
                    <button class="message-menu-item" onclick="copyMessage(${msg.msg_id}); closeAllMenus();" type="button">
                        <i class="fas fa-copy"></i>
                        <span>Copy</span>
                    </button>
                    <button class="message-menu-item" onclick="messageInfo(${msg.msg_id}); closeAllMenus();" type="button">
                        <i class="fas fa-info-circle"></i>
                        <span>Info</span>
                    </button>
                </div>
                
                <div class="message-bubble">
                    ${isGroup && !isMine ? `<div class="sender-name">${escapeHtml(msg.sender_username)}</div>` : ''}
                    ${attachmentHtml}
                    ${msg.content ? `<div class="message-text">${escapeHtml(msg.content)}</div>` : ''}
                    <div class="message-time">
                        ${msg.edited ? '<span class="edited-label">(edited)</span> ' : ''}
                        ${time}
                        ${isMine ? `<span class="message-status"><i class="fas fa-check"></i></span>` : ''}
                        ${isStarred ? `<i class="fas fa-star star-indicator"></i>` : ''}
                    </div>
                    ${reactionsHtml}
                </div>
            </div>
        </div>
    `;
}
function createDeletedMessageElement(msg, isGroup) {
    const isMine = msg.sender_id === currentUserId;
    const time = formatTime(msg.timestamp);
    
    return `
        <div class="message ${isMine ? 'mine' : 'theirs'} message-deleted" data-msg-id="${msg.msg_id}">
            <div class="message-bubble">
                ${isGroup && !isMine ? `<div class="sender-name">${msg.sender_username}</div>` : ''}
                <div style="opacity: 0.7; font-style: italic;">
                    <i class="fas fa-ban"></i> ${escapeHtml(msg.content)}
                </div>
                <div class="message-time">${time}</div>
            </div>
        </div>
    `;
}

function createAttachmentHtml(msg, isMine) {
    const isImage = msg.attachment_type === 'images';
    const originalName = msg.attachment_name || 'download';
    
    if (isImage) {
        return `
            <div class="attachment-preview">
                <img src="/api/files/download/${msg.attachment_path}" 
                     alt="${escapeHtml(originalName)}" 
                     onclick="openLightbox('/api/files/download/${msg.attachment_path}')"
                     onerror="console.error('Failed to load image')">
            </div>
        `;
    }
    
    const icon = getFileIconClass(msg.attachment_type);
    const attachmentId = `attachment_${msg.msg_id}`;
    const downloadUrl = `/api/files/download/${msg.attachment_path}/${encodeURIComponent(originalName)}`;
    const showDownloadButton = !isMine;
    
    return `
        <a href="${downloadUrl}" 
           download="${escapeHtml(originalName)}" 
           class="attachment-document" 
           id="${attachmentId}"
           ${showDownloadButton ? `onclick="handleAttachmentDownload(event, '${attachmentId}')"` : ''}
           style="text-decoration: none; display: block;">
            <i class="${icon} attachment-icon"></i>
            <div class="attachment-info">
                <div class="attachment-name">${escapeHtml(originalName)}</div>
                <div class="attachment-size">${formatFileSize(msg.attachment_size || 0)}</div>
            </div>
            ${showDownloadButton ? `<i class="fas fa-download attachment-download" id="download_icon_${msg.msg_id}"></i>` : ''}
        </a>
    `;
}

function handleAttachmentDownload(event, attachmentId) {
    console.log('Starting download for:', attachmentId);
    
    const attachmentEl = document.getElementById(attachmentId);
    const msgId = attachmentId.replace('attachment_', '');
    const downloadIcon = document.getElementById(`download_icon_${msgId}`);
    
    if (attachmentEl) {
        attachmentEl.classList.add('downloaded');
    }
    
    setTimeout(() => {
        if (downloadIcon) {
            downloadIcon.style.display = 'none';
            console.log('Download icon hidden for:', msgId);
        }
    }, 1000);
}

function getFileIconClass(type) {
    const icons = {
        'documents': 'fas fa-file-alt',
        'audio': 'fas fa-music',
        'video': 'fas fa-video',
        'archives': 'fas fa-file-archive',
        'images': 'fas fa-image'
    };
    return icons[type] || 'fas fa-file';
}

// =====================================================
// EMOJI REACTION FUNCTIONS
// =====================================================
async function toggleReaction(msgId, emoji) {
    try {
        const response = await fetch(`/api/messages/${msgId}/react`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ emoji })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Emit socket event for real-time update
            socket.emit('message_reaction', {
                msg_id: msgId,
                emoji: emoji,
                user_id: currentUserId,
                action: data.action,
                reactions: data.reactions
            });
            
            // Update UI locally
            updateMessageReactions(msgId, data.reactions);
        } else {
            showAlert(data.error || 'Failed to add reaction', 'danger');
        }
    } catch (error) {
        console.error('Error toggling reaction:', error);
        showAlert('Failed to add reaction', 'danger');
    }
}

function updateMessageReactions(msgId, reactions) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) return;
    
    let reactionsContainer = messageEl.querySelector('.message-reactions');
    
    if (!reactionsContainer) {
        const bubble = messageEl.querySelector('.message-bubble');
        reactionsContainer = document.createElement('div');
        reactionsContainer.className = 'message-reactions';
        bubble.appendChild(reactionsContainer);
    }
    
    // Rebuild reactions HTML
    let html = '';
    if (reactions && reactions.length > 0) {
        reactions.forEach(reaction => {
            const isMyReaction = reaction.user_ids.split(',').includes(String(currentUserId));
            html += `
                <button class="reaction-bubble ${isMyReaction ? 'my-reaction' : ''}" 
                        onclick="toggleReaction(${msgId}, '${reaction.emoji}')"
                        title="${reaction.count} reaction${reaction.count > 1 ? 's' : ''}">
                    ${reaction.emoji} ${reaction.count > 1 ? reaction.count : ''}
                </button>
            `;
        });
    }
    
    html += `
        <button class="add-reaction-btn" onclick="showEmojiPickerForMessage(${msgId}, event)" title="Add reaction">
            <i class="far fa-smile"></i>
        </button>
    `;
    
    reactionsContainer.innerHTML = html;
}

function showEmojiPickerForMessage(msgId, event) {
    event.stopPropagation();
    
    // Close any existing picker
    const existingPicker = document.querySelector('.emoji-picker-popup');
    if (existingPicker) existingPicker.remove();
    
    // Close the menu
    closeAllMenus();
    
    // Get the message element
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) return;
    
    const picker = document.createElement('div');
    picker.className = 'emoji-picker-popup active';
    picker.innerHTML = `
        <div class="emoji-grid-compact">
            ${['😀','😃','😄','😁','😅','😂','🤣','😊','😇','🙂','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🥸','🤩','🥳','😏','😒','😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶','😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕','🤑','🤠','👍','👎','👏','🙌','👐','🤲','🤝','🙏','✍️','💪','🦵','🦶','👂','🦻','👃','🧠','🫀','🫁','🦷','🦴','👀','👁️','👅','👄','💋','🩸','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','☸️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚛️','🉑','☢️','☣️','📴','📳','🈶','🈚','🈸','🈺','🈷️','✴️','🆚','💮','🉐','㊙️','㊗️','🈴','🈵','🈹','🈲','🅰️','🅱️','🆎','🆑','🅾️','🆘','❌','⭕','🛑','⛔','📛','🚫','💯','💢','♨️','🚷','🚯','🚳','🚱','🔞','📵','🚭','❗','❕','❓','❔','‼️','⁉️','🔅','🔆','〽️','⚠️','🚸','🔱','⚜️','🔰','♻️','✅','🈯','💹','❇️','✳️','❎','🌐','💠','Ⓜ️','🌀','💤','🏧','🚾','♿','🅿️','🈳','🈂️','🛂','🛃','🛄','🛅','🚹','🚺','🚼','⚧️','🚻','🚮','🎦','📶','🈁','🔣','ℹ️','🔤','🔡','🔠','🆖','🆗','🆙','🆒','🆕','🆓','0️⃣','1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟','🔢','#️⃣','*️⃣','⏏️','▶️','⏸️','⏯️','⏹️','⏺️','⏭️','⏮️','⏩','⏪','⏫','⏬','◀️','🔼','🔽','➡️','⬅️','⬆️','⬇️','↗️','↘️','↙️','↖️','↕️','↔️','↪️','↩️','⤴️','⤵️','🔀','🔁','🔂','🔄','🔃','🎵','🎶','➕','➖','➗','✖️','♾️','💲','💱','™️','©️','®️','👁️‍🗨️','🔚','🔙','🔛','🔝','🔜','〰️','➰','➿','✔️','☑️','🔘','🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','🟤','🔺','🔻','🔸','🔹','🔶','🔷','🔳','🔲','▪️','▫️','◾','◽','◼️','◻️','🟥','🟧','🟨','🟩','🟦','🟪','⬛','⬜','🟫','🔈','🔇','🔉','🔊','🔔','🔕','📣','📢','💬','💭','🗯️','♠️','♣️','♥️','♦️','🃏','🎴','🀄','🕐','🕑','🕒','🕓','🕔','🕕','🕖','🕗','🕘','🕙','🕚','🕛','🕜','🕝','🕞','🕟','🕠','🕡','🕢','🕣','🕤','🕥','🕦','🕧','🔥','💧','🌊','🎃','🎄','🎆','🎇','🧨','✨','🎈','🎉','🎊','🎋','🎍','🎎','🎏','🎐','🎑','🧧','🎀','🎁','🎗️','🎟️','🎫','🎖️','🏆','🏅','🥇','🥈','🥉','⚽','⚾','🥎','🏀','🏐','🏈','🏉','🎾','🥏','🎳','🏏','🏑','🏒','🥍','🏓','🏸','🥊','🥋','🥅','⛳','⛸️','🎣','🤿','🎽','🎿','🛷','🥌','🎯','🪀','🪁','🎱','🔮','🪄','🧿','🎮','🕹️','🎰','🎲','🧩','🧸','🪅','🪆','♠️','♥️','♦️','♣️','♟️','🃏','🀄','🎴','🎭','🖼️','🎨','🧵','🪡','🧶','🪢'].slice(0, 56).map(e => 
                `<button class="emoji-item-compact" onclick="selectEmojiForMessage(${msgId}, '${e}')">${e}</button>`
            ).join('')}
        </div>
    `;
    
    // Append picker to the message wrapper (not body)
    const messageWrapper = messageEl.querySelector('.message-wrapper');
    if (messageWrapper) {
        messageWrapper.style.position = 'relative';
        messageWrapper.appendChild(picker);
        
        // Adjust vertical position to align with message
        picker.style.top = '0';
    }
    
    // Close when clicking outside
    setTimeout(() => {
        document.addEventListener('click', function closePickerHandler(e) {
            if (!picker.contains(e.target)) {
                picker.remove();
                document.removeEventListener('click', closePickerHandler);
            }
        });
    }, 100);
}




function selectEmojiForMessage(msgId, emoji) {
    toggleReaction(msgId, emoji);
    const picker = document.querySelector('.emoji-picker-popup');
    if (picker) picker.remove();
}

async function loadMessageReactions(messages) {
    for (let msg of messages) {
        try {
            const response = await fetch(`/api/messages/${msg.msg_id}/reactions`);
            const data = await response.json();
            if (data.success) {
                msg.reactions = data.reactions;
            }
        } catch (error) {
            console.error(`Failed to load reactions for message ${msg.msg_id}:`, error);
        }
    }
    return messages;
}

// =====================================================
// MESSAGE MENU FUNCTIONS
// =====================================================
function toggleMessageMenu(msgId, event) {
    if (event) {
        event.stopPropagation();
        event.preventDefault();
    }
    
    const menuId = `menu-${msgId}`;
    const menu = document.getElementById(menuId);
    const button = event.target.closest('.message-menu-btn');
    
    if (!menu || !button) {
        console.error('Menu or button not found for message:', msgId);
        return;
    }
    
    const wasOpen = menu.classList.contains('show');
    closeAllMenus();
    
    if (!wasOpen) {
        menu.classList.add('show');
        
        const buttonRect = button.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        const messageEl = button.closest('.message');
        const isMine = messageEl.classList.contains('mine');
        
        if (isMine) {
            menu.style.left = '0';
            menu.style.right = 'auto';
        } else {
            menu.style.right = '0';
            menu.style.left = 'auto';
        }
        
        const viewportHeight = window.innerHeight;
        if (buttonRect.bottom + menuRect.height > viewportHeight) {
            menu.style.bottom = '100%';
            menu.style.top = 'auto';
            menu.style.marginBottom = '5px';
            menu.style.marginTop = '0';
        }
        
        console.log('✅ Menu opened for message', msgId);
    }
}

function closeAllMenus() {
    document.querySelectorAll('.message-menu.show').forEach(menu => {
        menu.classList.remove('show');
        menu.style.bottom = '';
        menu.style.top = '';
        menu.style.marginBottom = '';
        menu.style.marginTop = '';
    });
}

function setupClickOutsideHandler() {
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.message-menu') && 
            !e.target.closest('.message-menu-btn')) {
            closeAllMenus();
        }
    });
    
    const chatMessages = document.getElementById('chatMessages');
    if (chatMessages) {
        chatMessages.addEventListener('scroll', () => {
            closeAllMenus();
        });
    }
}

function copyMessage(msgId) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) return;
    
    const textEl = messageEl.querySelector('.message-text');
    if (!textEl) {
        showAlert('No text to copy', 'warning');
        return;
    }
    
    const text = textEl.textContent;
    
    navigator.clipboard.writeText(text).then(() => {
        showAlert('Message copied to clipboard', 'success');
    }).catch(err => {
        console.error('Failed to copy:', err);
        showAlert('Failed to copy message', 'danger');
    });
}

function messageInfo(msgId) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) return;
    
    const timeEl = messageEl.querySelector('.message-time');
    const time = timeEl ? timeEl.textContent.replace('(edited)', '').trim() : 'Unknown';
    const edited = messageEl.querySelector('.edited-label') ? 'Yes' : 'No';
    const starred = starredMessageIds.has(msgId) ? 'Yes' : 'No';
    
    const info = `
        <div class="message-info-content">
            <p><strong>Message ID:</strong> ${msgId}</p>
            <p><strong>Time:</strong> ${time}</p>
            <p><strong>Edited:</strong> ${edited}</p>
            <p><strong>Starred:</strong> ${starred}</p>
        </div>
    `;
    
    const modalHtml = `
        <div class="modal fade" id="messageInfoModal" tabindex="-1">
            <div class="modal-dialog modal-sm">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title">Message Info</h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body">${info}</div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                    </div>
                </div>
            </div>
        </div>
    `;
    
    const oldModal = document.getElementById('messageInfoModal');
    if (oldModal) oldModal.remove();
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    const modal = new bootstrap.Modal(document.getElementById('messageInfoModal'));
    modal.show();
    
    document.getElementById('messageInfoModal').addEventListener('hidden.bs.modal', function() {
        this.remove();
    });
}

// =====================================================
// STARRED MESSAGES
// =====================================================
async function loadStarredMessageIds() {
    try {
        console.log('⭐ Loading starred message IDs...');
        const response = await fetch('/api/starred/list');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.starred_messages) {
            starredMessageIds = new Set(data.starred_messages.map(msg => msg.msg_id));
            console.log(`✅ Loaded ${starredMessageIds.size} starred messages`);
        }
    } catch (error) {
        console.error('❌ Error loading starred messages:', error);
    }
}

async function toggleStarMessage(msgId, event) {
    if (event) {
        event.stopPropagation();
        event.preventDefault();
    }
    
    try {
        console.log(`⭐ Toggling star for message ${msgId}`);
        
        const response = await fetch(`/api/starred/toggle/${msgId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            if (data.starred) {
                starredMessageIds.add(msgId);
            } else {
                starredMessageIds.delete(msgId);
            }
            
            closeAllMenus();
            updateMessageStarUI(msgId, data.starred);
            showAlert(data.message, 'success');
            console.log(`✅ Star toggled: ${data.starred ? 'starred' : 'unstarred'}`);
        } else {
            showAlert(data.error || 'Failed to star message', 'danger');
        }
    } catch (error) {
        console.error('❌ Error toggling star:', error);
        showAlert('Failed to star message', 'danger');
    }
}

function updateMessageStarUI(msgId, isStarred) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) return;
    
    const menu = messageEl.querySelector('.message-menu');
    if (menu) {
        const starMenuItem = menu.querySelector('.message-menu-item:first-child');
        if (starMenuItem) {
            const icon = starMenuItem.querySelector('i');
            const text = starMenuItem.querySelector('span');
            
            if (icon) {
                icon.className = isStarred ? 'fas fa-star' : 'far fa-star';
            }
            if (text) {
                text.textContent = isStarred ? 'Unstar' : 'Star';
            }
        }
    }
    
    const timeEl = messageEl.querySelector('.message-time');
    if (timeEl) {
        let starIndicator = timeEl.querySelector('.star-indicator');
        
        if (isStarred && !starIndicator) {
            starIndicator = document.createElement('i');
            starIndicator.className = 'fas fa-star star-indicator';
            timeEl.appendChild(starIndicator);
            starIndicator.style.animation = 'starPop 0.3s ease';
        } else if (!isStarred && starIndicator) {
            starIndicator.style.animation = 'starFade 0.2s ease';
            setTimeout(() => starIndicator.remove(), 200);
        }
    }
}

async function showStarredMessages() {
    try {
        console.log('📋 Loading starred messages...');
        
        const response = await fetch('/api/starred/list');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.starred_messages || data.starred_messages.length === 0) {
            showAlert('No starred messages', 'info');
            return;
        }
        
        const modalContent = document.getElementById('starredMessagesContent');
        
        modalContent.innerHTML = `
            <div class="starred-messages-list">
                ${data.starred_messages.map(msg => createStarredMessageCard(msg)).join('')}
            </div>
        `;
        
        const modal = new bootstrap.Modal(document.getElementById('starredMessagesModal'));
        modal.show();
        
        console.log(`✅ Showing ${data.starred_messages.length} starred messages`);
    } catch (error) {
        console.error('❌ Error loading starred messages:', error);
        showAlert('Failed to load starred messages', 'danger');
    }
}

function createStarredMessageCard(msg) {
    const time = formatTime(msg.timestamp);
    
    let attachmentHtml = '';
    if (msg.attachment_path) {
        attachmentHtml = createAttachmentHtml(msg, msg.is_mine);
    }
    
    return `
        <div class="starred-message-card" data-msg-id="${msg.msg_id}">
            <div class="starred-message-header">
                <div>
                    <strong>${escapeHtml(msg.sender_username)}</strong>
                    ${msg.conversation_type === 'group' ? 
                        `<span class="badge bg-secondary ms-2"><i class="fas fa-users"></i> ${escapeHtml(msg.conversation_name || 'Group')}</span>` : 
                        `<span class="badge bg-primary ms-2"><i class="fas fa-user"></i> ${escapeHtml(msg.conversation_name || 'Direct')}</span>`
                    }
                </div>
                <button class="btn-unstar" onclick="toggleStarMessage(${msg.msg_id})" title="Unstar">
                    <i class="fas fa-star"></i>
                </button>
            </div>
            <div class="starred-message-content">
                ${msg.deleted ? 
                    `<div class="deleted-message"><i class="fas fa-ban"></i> ${escapeHtml(msg.content)}</div>` :
                    `
                        ${attachmentHtml}
                        ${msg.content ? `<div class="message-text">${escapeHtml(msg.content)}</div>` : ''}
                    `
                }
            </div>
            <div class="starred-message-footer">
                <small class="text-muted">
                    <i class="far fa-clock"></i> ${time}
                    ${msg.edited ? '<span class="edited-label">(edited)</span>' : ''}
                </small>
                <button class="btn btn-sm btn-outline-primary" onclick="jumpToMessage(${msg.conv_id}, ${msg.msg_id})">
                    <i class="fas fa-arrow-right"></i> Go to chat
                </button>
            </div>
        </div>
    `;
}

async function jumpToMessage(convId, msgId) {
    try {
        const modal = bootstrap.Modal.getInstance(document.getElementById('starredMessagesModal'));
        if (modal) modal.hide();
        
        const group = groups.find(g => g.group_id === convId);
        
        if (group) {
            await selectGroup(convId);
        } else {
            showAlert('Message found - please select the conversation from sidebar', 'info');
        }
        
        setTimeout(() => {
            const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
            if (messageEl) {
                messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                messageEl.style.animation = 'highlight 2s';
                setTimeout(() => {
                    messageEl.style.animation = '';
                }, 2000);
            }
        }, 500);
    } catch (error) {
        console.error('Error jumping to message:', error);
        showAlert('Could not navigate to message', 'danger');
    }
}

async function clearAllStarred() {
    if (!confirm('Remove all starred messages? This cannot be undone.')) return;
    
    try {
        const response = await fetch('/api/starred/clear', {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.success) {
            starredMessageIds.clear();
            
            if (currentContact) {
                await loadChat(currentContact.user_id);
            } else if (currentGroup) {
                await loadGroupChat(currentGroup.group_id);
            }
            
            const modal = bootstrap.Modal.getInstance(document.getElementById('starredMessagesModal'));
            if (modal) modal.hide();
            
            showAlert('All starred messages cleared', 'success');
        } else {
            showAlert(data.error || 'Failed to clear starred messages', 'danger');
        }
    } catch (error) {
        console.error('Error clearing starred messages:', error);
        showAlert('Failed to clear starred messages', 'danger');
    }
}

// =====================================================
// MESSAGE EDIT & DELETE
// =====================================================
async function editMessage(msgId) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (!messageEl) {
        showAlert('Message not found', 'danger');
        return;
    }
    
    const bubble = messageEl.querySelector('.message-bubble');
    if (!bubble) return;
    
    const textEl = bubble.querySelector('.message-text');
    if (!textEl) {
        showAlert('Cannot edit messages with only attachments', 'warning');
        return;
    }
    
    const currentContent = textEl.textContent.trim();
    
    if (currentContent === 'This message was deleted') {
        showAlert('Cannot edit deleted messages', 'warning');
        return;
    }
    
    const newContent = prompt('Edit message:', currentContent);
    
    if (!newContent || newContent.trim() === '' || newContent === currentContent) {
        return;
    }
    
    try {
        console.log(`✏️ Editing message ${msgId}`);
        
        const response = await fetch(`/api/messages/edit/${msgId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: newContent.trim() })
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            console.log('✅ Message edited successfully');
            
            const editData = {
                sender_id: currentUserId,
                msg_id: msgId,
                content: newContent.trim()
            };
            
            if (currentContact) {
                editData.receiver_id = currentContact.user_id;
            } else if (currentGroup) {
                editData.group_id = currentGroup.group_id;
            }
            
            socket.emit('edit_message', editData);
            handleMessageEdited({
                msg_id: msgId,
                content: newContent.trim(),
                edited: true
            });
            
            showAlert('Message updated', 'success');
        } else {
            showAlert(data.error || 'Failed to edit message', 'danger');
        }
    } catch (error) {
        console.error('❌ Error editing message:', error);
        showAlert('Failed to edit message. Please try again.', 'danger');
    }
}

async function deleteMessage(msgId) {
    if (!confirm('Delete this message? This cannot be undone.')) return;
    
    try {
        console.log(`🗑️ Deleting message ${msgId}`);
        
        const response = await fetch(`/api/messages/delete/${msgId}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            console.log('✅ Message deleted successfully');
            
            const deleteData = {
                sender_id: currentUserId,
                msg_id: msgId
            };
            
            if (currentContact) {
                deleteData.receiver_id = currentContact.user_id;
            } else if (currentGroup) {
                deleteData.group_id = currentGroup.group_id;
            }
            
            socket.emit('delete_message', deleteData);
            handleMessageDeleted({ msg_id: msgId });
            showAlert('Message deleted', 'success');
        } else {
            showAlert(data.error || 'Failed to delete message', 'danger');
        }
    } catch (error) {
        console.error('❌ Error deleting message:', error);
        showAlert('Failed to delete message. Please try again.', 'danger');
    }
}

function handleMessageDeleted(data) {
    console.log('🗑️ Handling message deletion:', data);
    
    const messageEl = document.querySelector(`[data-msg-id="${data.msg_id}"]`);
    
    if (messageEl) {
        messageEl.classList.add('message-deleted');
        
        const menuBtn = messageEl.querySelector('.message-menu-btn');
        if (menuBtn) menuBtn.remove();
        
        const bubble = messageEl.querySelector('.message-bubble');
        if (bubble) {
            const senderName = bubble.querySelector('.sender-name');
            const senderNameHtml = senderName ? senderName.outerHTML : '';
            const timeEl = bubble.querySelector('.message-time');
            const timeHtml = timeEl ? timeEl.outerHTML : '';
            
            bubble.innerHTML = `
                ${senderNameHtml}
                <div style="opacity: 0.7; font-style: italic;">
                    <i class="fas fa-ban"></i> This message was deleted
                </div>
                ${timeHtml}
            `;
        }
        
        console.log('✅ Message UI updated to show as deleted');
    }
}

function handleMessageEdited(data) {
    console.log('✏️ Handling message edit:', data);
    
    const messageEl = document.querySelector(`[data-msg-id="${data.msg_id}"]`);
    
    if (messageEl) {
        const textEl = messageEl.querySelector('.message-text');
        if (textEl) {
            textEl.textContent = data.content;
            console.log('✅ Message content updated');
        }
        
        const timeEl = messageEl.querySelector('.message-time');
        if (timeEl) {
            let editedLabel = timeEl.querySelector('.edited-label');
            if (!editedLabel) {
                editedLabel = document.createElement('span');
                editedLabel.className = 'edited-label';
                editedLabel.textContent = '(edited)';
                timeEl.insertBefore(editedLabel, timeEl.firstChild);
                console.log('✅ Added edited label');
            }
        }
    }
}

// =====================================================
// SOCKET.IO CONNECTION & EVENTS
// =====================================================
function connectSocket() {
    socket = io({
        query: { user_id: currentUserId },
        transports: ['websocket', 'polling']
    });
    
    socket.on('connect', () => {
        console.log('✅ Connected to server');
        showAlert('Connected to server', 'success');
        socket.emit('get_online_users');
    });
    
    socket.on('disconnect', () => {
        console.log('❌ Disconnected from server');
        showAlert('Disconnected from server', 'warning');
    });
    
    socket.on('connect_error', (error) => {
        console.error('Connection error:', error);
        showAlert('Connection error. Retrying...', 'danger');
    });
    
    socket.on('user_online', (data) => {
        console.log('User online:', data.user_id);
        updateUserStatus(data.user_id, 'online');
    });
    
    socket.on('user_offline', (data) => {
        console.log('User offline:', data.user_id);
        updateUserStatus(data.user_id, 'offline');
    });
    
    socket.on('online_users_list', (data) => {
        console.log('Online users:', data.users);
        data.users.forEach(userId => updateUserStatus(userId, 'online'));
    });
    
    socket.on('new_message', handleNewMessage);
    socket.on('message_sent', (data) => {
        console.log('✅ Message sent confirmation:', data);
        if (currentContact && data.receiver_id === currentContact.user_id) {
            appendMessage(data, false);
        }
    });
    socket.on('message_delivered', (data) => {
        console.log('📬 Message delivered:', data);
        updateMessageStatus(data.msg_id, 'delivered');
    });
    socket.on('messages_read', (data) => {
        console.log('👁️ Messages read by:', data.reader_id);
        updateMessagesReadStatus(data.reader_id);
    });
    socket.on('message_deleted', handleMessageDeleted);
    socket.on('message_edited', handleMessageEdited);
    
    // EMOJI REACTION EVENT
    socket.on('reaction_updated', (data) => {
        console.log('👍 Reaction update received:', data);
        updateMessageReactions(data.msg_id, data.reactions);
    });
    
    socket.on('new_group_message', handleNewGroupMessage);
    
    socket.on('user_typing', (data) => {
        if (currentContact && data.user_id === currentContact.user_id) {
            showTypingIndicator(data.is_typing);
        }
    });
    
    socket.on('group_user_typing', (data) => {
        if (currentGroup && data.group_id === currentGroup.group_id) {
            showGroupTypingIndicator(data.username, data.is_typing);
        }
    });
    
    socket.on('message_error', (data) => {
        console.error('Message error:', data);
        showAlert(data.error || 'Failed to send message', 'danger');
    });
    
    socket.on('group_message_error', (data) => {
        console.error('Group message error:', data);
        showAlert(data.error || 'Failed to send group message', 'danger');
    });
}

// =====================================================
// EVENT LISTENERS SETUP
// =====================================================
function setupEventListeners() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', filterContacts);
    }
    
    const searchGroupInput = document.getElementById('searchGroupInput');
    if (searchGroupInput) {
        searchGroupInput.addEventListener('input', filterGroups);
    }
    
    const searchUsers = document.getElementById('searchUsers');
    if (searchUsers) {
        searchUsers.addEventListener('input', debounce(searchUsersHandler, 300));
    }
    
    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
        chatInput.addEventListener('keypress', handleChatKeypress);
        chatInput.addEventListener('input', handleChatTyping);
    }
}

function handleChatKeypress(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

function handleChatTyping() {
    const typingData = {
        sender_id: currentUserId,
        is_typing: true
    };
    
    if (currentContact) {
        socket.emit('typing', {
            ...typingData,
            receiver_id: currentContact.user_id
        });
    } else if (currentGroup) {
        socket.emit('group_typing', {
            ...typingData,
            group_id: currentGroup.group_id,
            sender_username: currentUsername
        });
    }
    
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
        typingData.is_typing = false;
        
        if (currentContact) {
            socket.emit('typing', {
                ...typingData,
                receiver_id: currentContact.user_id
            });
        } else if (currentGroup) {
            socket.emit('group_typing', {
                ...typingData,
                group_id: currentGroup.group_id,
                sender_username: currentUsername
            });
        }
    }, 1000);
}

// =====================================================
// FILE UPLOAD
// =====================================================
function setupFileUpload() {
    const fileInput = document.getElementById('fileInput');
    const btnAttach = document.getElementById('btnAttach');
    
    if (btnAttach && fileInput) {
        btnAttach.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', handleFileSelect);
    }
}

function handleFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
        showAlert('File too large. Maximum size is 50MB', 'danger');
        return;
    }
    
    selectedFile = file;
    showFilePreview(file);
}

function showFilePreview(file) {
    const preview = document.getElementById('fileAttachmentPreview');
    const fileName = document.getElementById('filePreviewName');
    const fileSize = document.getElementById('filePreviewSize');
    const fileIcon = document.getElementById('filePreviewIcon');
    
    if (preview && fileName && fileSize && fileIcon) {
        fileName.textContent = file.name;
        fileSize.textContent = formatFileSize(file.size);
        fileIcon.className = `file-preview-icon ${getFileIconFromMime(file.type)}`;
        preview.classList.add('active');
    }
}

function removeFileAttachment() {
    selectedFile = null;
    const preview = document.getElementById('fileAttachmentPreview');
    const fileInput = document.getElementById('fileInput');
    
    if (preview) preview.classList.remove('active');
    if (fileInput) fileInput.value = '';
}

function getFileIconFromMime(mimeType) {
    if (mimeType.startsWith('image/')) return 'fas fa-image';
    if (mimeType.startsWith('video/')) return 'fas fa-video';
    if (mimeType.startsWith('audio/')) return 'fas fa-music';
    if (mimeType.includes('pdf')) return 'fas fa-file-pdf';
    if (mimeType.includes('word')) return 'fas fa-file-word';
    if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return 'fas fa-file-excel';
    if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return 'fas fa-file-powerpoint';
    if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('archive')) return 'fas fa-file-archive';
    return 'fas fa-file';
}

async function uploadFile(file) {
    try {
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await fetch('/api/files/upload', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        return data.success ? data.file : null;
    } catch (error) {
        console.error('Error uploading file:', error);
        return null;
    }
}

// =====================================================
// CONTACTS MANAGEMENT
// =====================================================
async function loadContacts() {
    try {
        console.log('📋 Loading contacts...');
        const response = await fetch('/api/contacts/list');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('📋 Raw contacts data:', data);
        
        contacts = data.contacts || [];
        renderContacts();
        
        console.log('✅ Contacts loaded:', contacts.length);
    } catch (error) {
        console.error('❌ Error loading contacts:', error);
        showAlert('Failed to load contacts', 'danger');
        showContactsError();
    }
}
function renderContacts() {
    const container = document.getElementById('contactsList');
    
    if (contacts.length === 0) {
        container.innerHTML = `
            <div style="padding: 20px; text-align: center; color: #999;">
                <p><i class="fas fa-user-friends"></i></p>
                <p>No contacts yet</p>
                <p><small>Click "Add Contact" to get started</small></p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = contacts.map(contact => {
        // Create avatar HTML with fallback to initials
        const initials = contact.username.substring(0, 2).toUpperCase();
        const avatarHtml = contact.profile_picture 
            ? `<img src="/api/auth/profile-pic/${contact.profile_picture}" class="profile-avatar" alt="${contact.username}">`
            : `<div class="default-avatar">${initials}</div>`;
        
        return `
            <div class="contact-item" data-user-id="${contact.user_id}" onclick="selectContact(${contact.user_id})">
                <div class="contact-item-with-avatar">
                    ${avatarHtml}
                    <div class="contact-info">
                        <div class="contact-name">
                            <span class="status-badge ${contact.status === 'online' ? 'status-online' : 'status-offline'}"></span>
                            ${contact.username}
                        </div>
                        <div class="contact-status">${contact.email}</div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}
function filterContacts() {
    const search = document.getElementById('searchInput').value.toLowerCase();
    const items = document.querySelectorAll('#contactsList .contact-item');
    
    items.forEach(item => {
        const name = item.querySelector('.contact-name').textContent.toLowerCase();
        const email = item.querySelector('.contact-status').textContent.toLowerCase();
        item.style.display = (name.includes(search) || email.includes(search)) ? '' : 'none';
    });
}

async function selectContact(userId) {
    currentGroup = null;
    currentContact = contacts.find(c => c.user_id === userId);
    
    if (!currentContact) {
        console.error('Contact not found:', userId);
        return;
    }
    
    document.querySelectorAll('.contact-item').forEach(item => item.classList.remove('active'));
    document.querySelector(`[data-user-id="${userId}"]`)?.classList.add('active');
    
    await loadChat(userId);
    
    socket.emit('mark_read', {
        user_id: currentUserId,
        contact_id: userId
    });
}

function showContactsError() {
    const container = document.getElementById('contactsList');
    container.innerHTML = `
        <div style="padding: 20px; text-align: center; color: #dc3545;">
            <p><i class="fas fa-exclamation-triangle"></i></p>
            <p>Failed to load contacts</p>
            <button class="btn btn-sm btn-primary mt-2" onclick="loadContacts()">Retry</button>
        </div>
    `;
}

// =====================================================
// GROUPS MANAGEMENT
// =====================================================
async function loadGroups() {
    try {
        console.log('👥 Loading groups...');
        const response = await fetch('/api/groups/list');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('👥 Raw groups data:', data);
        
        groups = data.groups || [];
        renderGroups();
        
        if (socket && socket.connected) {
            groups.forEach(group => {
                socket.emit('join_group', {
                    user_id: currentUserId,
                    group_id: group.group_id
                });
            });
        }
        
        console.log('✅ Groups loaded:', groups.length);
    } catch (error) {
        console.error('❌ Error loading groups:', error);
        showAlert('Failed to load groups', 'danger');
        showGroupsError();
    }
}

function renderGroups() {
    const container = document.getElementById('groupsList');
    
    if (groups.length === 0) {
        container.innerHTML = `
            <div style="padding: 20px; text-align: center; color: #999;">
                <p><i class="fas fa-users"></i></p>
                <p>No groups yet</p>
                <p><small>Click "Create Group" to get started</small></p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = groups.map(group => `
        <div class="group-item" data-group-id="${group.group_id}" onclick="selectGroup(${group.group_id})">
            <div class="contact-info">
                <div class="contact-name">
                    <i class="fas fa-users"></i> ${group.name}
                    <span class="group-badge">${group.member_count}</span>
                </div>
                <div class="contact-status">
                    ${group.role === 'admin' ? '<i class="fas fa-crown"></i>' : ''} 
                    ${group.member_count} members
                </div>
            </div>
            ${group.unread_count > 0 ? `<span class="unread-badge">${group.unread_count}</span>` : ''}
        </div>
    `).join('');
}

function filterGroups() {
    const search = document.getElementById('searchGroupInput').value.toLowerCase();
    const items = document.querySelectorAll('#groupsList .group-item');
    
    items.forEach(item => {
        const name = item.querySelector('.contact-name').textContent.toLowerCase();
        item.style.display = name.includes(search) ? '' : 'none';
    });
}

async function selectGroup(groupId) {
    currentContact = null;
    currentGroup = groups.find(g => g.group_id === groupId);
    
    if (!currentGroup) {
        console.error('Group not found:', groupId);
        return;
    }
    
    document.querySelectorAll('.group-item').forEach(item => item.classList.remove('active'));
    document.querySelector(`[data-group-id="${groupId}"]`)?.classList.add('active');
    
    await loadGroupChat(groupId);
}

function showGroupsError() {
    const container = document.getElementById('groupsList');
    container.innerHTML = `
        <div style="padding: 20px; text-align: center; color: #dc3545;">
            <p><i class="fas fa-exclamation-triangle"></i></p>
            <p>Failed to load groups</p>
            <button class="btn btn-sm btn-primary mt-2" onclick="loadGroups()">Retry</button>
        </div>
    `;
}

// =====================================================
// CHAT LOADING & RENDERING
// =====================================================
async function loadChat(contactId) {
    try {
        const response = await fetch(`/api/messages/history/${contactId}`);
        const data = await response.json();
        
        renderChatHeader(currentContact);
        await renderMessages(data.messages || []);
        
        console.log('✅ Chat loaded:', data.messages?.length || 0, 'messages');
    } catch (error) {
        console.error('Error loading chat:', error);
        showAlert('Failed to load chat', 'danger');
    }
}

async function loadGroupChat(groupId) {
    try {
        const response = await fetch(`/api/groups/${groupId}/messages`);
        const data = await response.json();
        
        renderGroupChatHeader(currentGroup);
        await renderMessages(data.messages || [], true);
        
        console.log('✅ Group chat loaded:', data.messages?.length || 0, 'messages');
    } catch (error) {
        console.error('Error loading group chat:', error);
        showAlert('Failed to load group chat', 'danger');
    }
}
function renderChatHeader(contact) {
    const container = document.getElementById('chatContainer');
    
    // Create avatar with initials fallback
    const initials = contact.username.substring(0, 2).toUpperCase();
    const avatarHtml = contact.profile_picture 
        ? `<img src="/api/auth/profile-pic/${contact.profile_picture}" class="profile-avatar-chat" alt="${contact.username}">`
        : `<div class="default-avatar" style="width: 35px; height: 35px; margin-right: 10px;">${initials}</div>`;
    
    container.innerHTML = `
        <div class="chat-header">
            <div class="chat-user-info" style="display: flex; align-items: center;">
                ${avatarHtml}
                <div>
                    <h4 style="margin: 0;">
                        <span class="status-badge ${contact.status === 'online' ? 'status-online' : 'status-offline'}"></span>
                        ${contact.username}
                    </h4>
                    <div class="chat-user-status" id="userStatus">${contact.status}</div>
                    <div class="typing-indicator d-none" id="typingIndicator">typing...</div>
                </div>
            </div>
        </div>
        <div class="chat-messages" id="chatMessages"></div>
        ${getChatInputHtml()}
    `;
    
    setupEventListeners();
    setupFileUpload();
}

function renderGroupChatHeader(group) {
    const container = document.getElementById('chatContainer');
    
    container.innerHTML = `
        <div class="chat-header">
            <div class="chat-user-info">
                <h4>
                    <i class="fas fa-users"></i> ${group.name}
                </h4>
                <div class="chat-user-status">${group.member_count} members</div>
                <div class="typing-indicator d-none" id="typingIndicator">Someone is typing...</div>
            </div>
            <button class="btn btn-sm btn-outline-primary" onclick="showGroupInfo(${group.group_id})">
                <i class="fas fa-info-circle"></i> Info
            </button>
        </div>
        <div class="chat-messages" id="chatMessages"></div>
        ${getChatInputHtml()}
    `;
    
    setupEventListeners();
    setupFileUpload();
}

function getChatInputHtml() {
    return `
        <div class="chat-input-container">
            <div class="file-attachment-preview" id="fileAttachmentPreview">
                <i class="file-preview-icon fas fa-file" id="filePreviewIcon"></i>
                <div class="file-preview-info">
                    <div class="file-preview-name" id="filePreviewName">filename.pdf</div>
                    <div class="file-preview-size" id="filePreviewSize">2.5 MB</div>
                </div>
                <button class="btn-remove-file" onclick="removeFileAttachment()">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="input-row">
                <button class="btn-attach" id="btnAttach">
                    <i class="fas fa-paperclip"></i>
                </button>
                <input type="text" class="chat-input" id="chatInput" placeholder="Type a message...">
                <button class="btn-send" onclick="sendMessage()">
                    <i class="fas fa-paper-plane"></i> Send
                </button>
            </div>
        </div>
    `;
}

async function renderMessages(messages, isGroup = false) {
    const container = document.getElementById('chatMessages');
    
    if (messages.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px; color: #999;">
                <i class="fas fa-comments" style="font-size: 60px; margin-bottom: 20px; opacity: 0.3;"></i>
                <p>No messages yet</p>
                <p><small>Start the conversation!</small></p>
            </div>
        `;
        return;
    }
    
    // Load reactions for all messages
    const messagesWithReactions = await loadMessageReactions(messages);
    
    container.innerHTML = messagesWithReactions.map(msg => {
        return msg.deleted ? createDeletedMessageElement(msg, isGroup) : createMessageElement(msg, isGroup);
    }).join('');
    
    scrollToBottom();
}

// =====================================================
// MESSAGE SENDING
// =====================================================
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const content = input.value.trim();
    
    if (!content && !selectedFile) return;
    
    let attachmentData = null;
    
    if (selectedFile) {
        console.log('📎 Uploading file:', selectedFile.name);
        attachmentData = await uploadFile(selectedFile);
        if (!attachmentData) {
            showAlert('Failed to upload file', 'danger');
            return;
        }
        console.log('✅ File uploaded:', attachmentData);
    }
    
    const messageData = {
        sender_id: currentUserId,
        content: content,
        attachment_path: attachmentData?.filename,
        attachment_name: attachmentData?.original_name,
        attachment_type: attachmentData?.type,
        attachment_size: attachmentData?.size
    };
    
    if (currentContact) {
        console.log('📨 Sending direct message to:', currentContact.user_id);
        socket.emit('send_message', {
            ...messageData,
            receiver_id: currentContact.user_id
        });
    } else if (currentGroup) {
        console.log('📨 Sending group message to:', currentGroup.group_id);
        socket.emit('send_group_message', {
            ...messageData,
            group_id: currentGroup.group_id
        });
    }
    
    input.value = '';
    removeFileAttachment();
}

// =====================================================
// MESSAGE HANDLERS
// =====================================================
function handleNewMessage(data) {
    console.log('📨 New message received:', data);
    
    if (currentContact && data.sender_id === currentContact.user_id) {
        appendMessage(data, false);
        socket.emit('mark_read', {
            user_id: currentUserId,
            contact_id: currentContact.user_id
        });
    } else {
        showAlert(`New message from ${data.sender_username}`, 'info');
    }
}

function handleNewGroupMessage(data) {
    console.log('📨 Handling group message:', data);
    
    if (currentGroup && data.group_id === currentGroup.group_id) {
        appendMessage(data, true);
    } else {
        showAlert('New message in group', 'info');
    }
}

function appendMessage(msg, isGroup) {
    const container = document.getElementById('chatMessages');
    
    if (container.querySelector('.fas.fa-comments')) {
        container.innerHTML = '';
    }
    
    const messageHtml = createMessageElement(msg, isGroup);
    container.insertAdjacentHTML('beforeend', messageHtml);
    scrollToBottom();
}

// =====================================================
// USER SEARCH & CONTACTS
// =====================================================
async function searchUsersHandler() {
    const query = document.getElementById('searchUsers').value.trim();
    const resultsDiv = document.getElementById('searchResults');
    
    if (query.length < 2) {
        resultsDiv.classList.add('d-none');
        return;
    }
    
    try {
        const response = await fetch(`/api/contacts/search?q=${encodeURIComponent(query)}`);
        const data = await response.json();
        
        if (data.results.length === 0) {
            resultsDiv.innerHTML = '<div style="padding: 15px; text-align: center; color: #999;">No users found</div>';
        } else {
            resultsDiv.innerHTML = data.results.map(user => `
                <div class="search-result-item">
                    <div>
                        <strong>${user.username}</strong>
                        <br><small>${user.email}</small>
                    </div>
                    ${user.is_contact ? 
                        '<span class="badge bg-success">Contact</span>' : 
                        `<button class="btn btn-sm btn-primary" onclick="addContact(${user.user_id})">Add</button>`
                    }
                </div>
            `).join('');
        }
        
        resultsDiv.classList.remove('d-none');
    } catch (error) {
        console.error('Error searching users:', error);
        showAlert('Failed to search users', 'danger');
    }
}

async function addContact(userId) {
    try {
        const response = await fetch('/api/contacts/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contact_user_id: userId })
        });
        
        const data = await response.json();
        
        if (data.success) {
            showAlert('Contact added successfully', 'success');
            await loadContacts();
            searchUsersHandler();
        } else {
            showAlert(data.error || 'Failed to add contact', 'danger');
        }
    } catch (error) {
        console.error('Error adding contact:', error);
        showAlert('Failed to add contact', 'danger');
    }
}

// =====================================================
// GROUP OPERATIONS
// =====================================================
async function createGroup() {
    const nameInput = document.getElementById('groupName');
    const name = nameInput.value.trim();
    
    if (!name) {
        showAlert('Please enter a group name', 'warning');
        return;
    }
    
    const selectedMembers = Array.from(document.querySelectorAll('.member-item.member-selected'))
        .map(item => parseInt(item.dataset.userId));
    
    if (selectedMembers.length === 0) {
        showAlert('Please select at least one member', 'warning');
        return;
    }
    
    try {
        const response = await fetch('/api/groups/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                members: selectedMembers,
                privacy: 'private'
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            showAlert('Group created successfully', 'success');
            await loadGroups();
            
            const modal = bootstrap.Modal.getInstance(document.getElementById('createGroupModal'));
            modal.hide();
            
            nameInput.value = '';
        } else {
            showAlert(data.error || 'Failed to create group', 'danger');
        }
    } catch (error) {
        console.error('Error creating group:', error);
        showAlert('Failed to create group', 'danger');
    }
}

function toggleMember(userId) {
    const item = document.querySelector(`.member-item[data-user-id="${userId}"]`);
    const checkbox = item.querySelector('input[type="checkbox"]');
    
    item.classList.toggle('member-selected');
    checkbox.checked = !checkbox.checked;
}

async function showGroupInfo(groupId) {
    try {
        const response = await fetch(`/api/groups/${groupId}`);
        const data = await response.json();
        
        if (data.success) {
            const group = data.group;
            const content = document.getElementById('groupInfoContent');
            
            content.innerHTML = `
                <div class="mb-3">
                    <h5>${group.name}</h5>
                    <p class="text-muted">Created by ${group.creator_username}</p>
                </div>
                
                <div class="mb-3">
                    <h6>Members (${group.members.length})</h6>
                    <div class="list-group">
                        ${group.members.map(member => `
                            <div class="list-group-item">
                                <div class="d-flex justify-content-between">
                                    <div>
                                        <strong>${member.username}</strong>
                                        ${member.role === 'admin' ? '<i class="fas fa-crown text-warning ms-2"></i>' : ''}
                                        <br><small class="text-muted">${member.email}</small>
                                    </div>
                                    ${group.user_role === 'admin' && member.user_id !== group.created_by ? 
                                        `<button class="btn btn-sm btn-danger" onclick="removeMember(${groupId}, ${member.user_id})">
                                            <i class="fas fa-times"></i>
                                        </button>` : ''
                                    }
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                
                ${group.user_role === 'admin' && group.created_by === currentUserId ? 
                    `<button class="btn btn-danger w-100" onclick="deleteGroup(${groupId})">
                        <i class="fas fa-trash"></i> Delete Group
                    </button>` : 
                    `<button class="btn btn-warning w-100" onclick="leaveGroup(${groupId})">
                        <i class="fas fa-sign-out-alt"></i> Leave Group
                    </button>`
                }
            `;
            
            const modal = new bootstrap.Modal(document.getElementById('groupInfoModal'));
            modal.show();
        }
    } catch (error) {
        console.error('Error loading group info:', error);
        showAlert('Failed to load group info', 'danger');
    }
}

async function removeMember(groupId, memberId) {
    if (!confirm('Remove this member from the group?')) return;
    
    try {
        const response = await fetch(`/api/groups/${groupId}/remove-member/${memberId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.success) {
            showAlert('Member removed', 'success');
            showGroupInfo(groupId);
        } else {
            showAlert(data.error || 'Failed to remove member', 'danger');
        }
    } catch (error) {
        console.error('Error removing member:', error);
        showAlert('Failed to remove member', 'danger');
    }
}

async function leaveGroup(groupId) {
    if (!confirm('Leave this group?')) return;
    
    try {
        const response = await fetch(`/api/groups/${groupId}/leave`, {
            method: 'POST'
        });
        
        const data = await response.json();
        
        if (data.success) {
            showAlert('Left group successfully', 'success');
            await loadGroups();
            
            const modal = bootstrap.Modal.getInstance(document.getElementById('groupInfoModal'));
            modal.hide();
            
            document.getElementById('chatContainer').innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-comments"></i>
                    <h3>Select a contact or group to start chatting</h3>
                </div>
            `;
        } else {
            showAlert(data.error || 'Failed to leave group', 'danger');
        }
    } catch (error) {
        console.error('Error leaving group:', error);
        showAlert('Failed to leave group', 'danger');
    }
}

async function deleteGroup(groupId) {
    if (!confirm('Delete this group? This cannot be undone.')) return;
    
    try {
        const response = await fetch(`/api/groups/${groupId}/delete`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.success) {
            showAlert('Group deleted successfully', 'success');
            await loadGroups();
            
            const modal = bootstrap.Modal.getInstance(document.getElementById('groupInfoModal'));
            modal.hide();
            
            document.getElementById('chatContainer').innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-comments"></i>
                    <h3>Select a contact or group to start chatting</h3>
                </div>
            `;
        } else {
            showAlert(data.error || 'Failed to delete group', 'danger');
        }
    } catch (error) {
        console.error('Error deleting group:', error);
        showAlert('Failed to delete group', 'danger');
    }
}

document.getElementById('createGroupModal')?.addEventListener('show.bs.modal', async () => {
    const membersList = document.getElementById('membersList');
    
    membersList.innerHTML = contacts.map(contact => `
        <div class="member-item" data-user-id="${contact.user_id}" 
             onclick="toggleMember(${contact.user_id})">
            <div>
                <strong>${contact.username}</strong>
                <br><small>${contact.email}</small>
            </div>
            <input type="checkbox" class="form-check-input">
        </div>
    `).join('');
});

// =====================================================
// STATUS & TYPING INDICATORS
// =====================================================
function updateUserStatus(userId, status) {
    const contactItem = document.querySelector(`[data-user-id="${userId}"]`);
    if (contactItem) {
        const badge = contactItem.querySelector('.status-badge');
        if (badge) {
            badge.className = `status-badge ${status === 'online' ? 'status-online' : 'status-offline'}`;
        }
    }
    
    if (currentContact && currentContact.user_id === userId) {
        const headerBadge = document.querySelector('.chat-header .status-badge');
        const statusText = document.getElementById('userStatus');
        
        if (headerBadge) {
            headerBadge.className = `status-badge ${status === 'online' ? 'status-online' : 'status-offline'}`;
        }
        if (statusText) {
            statusText.textContent = status;
        }
    }
}

function updateMessageStatus(msgId, status) {
    const messageEl = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (messageEl) {
        const statusEl = messageEl.querySelector('.message-status i');
        if (statusEl && status === 'delivered') {
            statusEl.className = 'fas fa-check-double';
        }
    }
}

function updateMessagesReadStatus(readerId) {
    if (currentContact && currentContact.user_id === readerId) {
        document.querySelectorAll('.message.mine .message-status i').forEach(icon => {
            icon.className = 'fas fa-check-double';
            icon.style.color = '#4CAF50';
        });
    }
}

function showTypingIndicator(isTyping) {
    const indicator = document.getElementById('typingIndicator');
    const status = document.getElementById('userStatus');
    
    if (indicator && status) {
        if (isTyping) {
            status.classList.add('d-none');
            indicator.classList.remove('d-none');
        } else {
            status.classList.remove('d-none');
            indicator.classList.add('d-none');
        }
    }
}

function showGroupTypingIndicator(username, isTyping) {
    const indicator = document.getElementById('typingIndicator');
    
    if (indicator) {
        if (isTyping) {
            indicator.textContent = `${username} is typing...`;
            indicator.classList.remove('d-none');
        } else {
            indicator.classList.add('d-none');
        }
    }
}

// =====================================================
// IMAGE LIGHTBOX
// =====================================================
function openLightbox(imageUrl) {
    const lightbox = document.getElementById('imageLightbox');
    const image = document.getElementById('lightboxImage');
    
    image.src = imageUrl;
    lightbox.classList.add('active');
}

function closeLightbox() {
    const lightbox = document.getElementById('imageLightbox');
    lightbox.classList.remove('active');
}
// =====================================================
// DARK MODE TOGGLE
// =====================================================
function toggleDarkMode() {
    const body = document.body;
    const icon = document.querySelector('#darkModeToggle i');
    
    body.classList.toggle('dark-mode');
    
    // Update icon
    if (body.classList.contains('dark-mode')) {
        icon.className = 'fas fa-sun';
        localStorage.setItem('darkMode', 'enabled');
    } else {
        icon.className = 'fas fa-moon';
        localStorage.setItem('darkMode', 'disabled');
    }
}

// Load dark mode preference when page loads
window.addEventListener('DOMContentLoaded', () => {
    const darkMode = localStorage.getItem('darkMode');
    const icon = document.querySelector('#darkModeToggle i');
    
    if (darkMode === 'enabled') {
        document.body.classList.add('dark-mode');
        if (icon) icon.className = 'fas fa-sun';
    }
});