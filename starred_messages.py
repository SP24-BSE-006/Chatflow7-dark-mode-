from flask import Blueprint, jsonify, request, session
from database.db import db
from decorators import login_required 
import traceback

starred_bp = Blueprint('starred', __name__, url_prefix='/api/starred')

# =====================================================
# STAR/UNSTAR MESSAGE
# =====================================================
@starred_bp.route('/toggle/<int:msg_id>', methods=['POST'])
@login_required
def toggle_star_message(msg_id):
    """Star or unstar a message"""
    try:
        current_user_id = session.get('user_id')
        
        print(f"⭐ Toggle star for message {msg_id} by user {current_user_id}")
        
        # Check if message exists
        msg_query = "SELECT msg_id, deleted FROM MESSAGE WHERE msg_id = %s"
        message = db.execute_query(msg_query, (msg_id,))
        
        if not message:
            return jsonify({'success': False, 'error': 'Message not found'}), 404
        
        # Check if already starred
        check_query = """
            SELECT * FROM STARREDMESSAGES 
            WHERE user_id = %s AND msg_id = %s
        """
        existing = db.execute_query(check_query, (current_user_id, msg_id))
        
        if existing:
            # Unstar the message
            delete_query = """
                DELETE FROM STARREDMESSAGES 
                WHERE user_id = %s AND msg_id = %s
            """
            result = db.execute_update(delete_query, (current_user_id, msg_id))
            
            if result:
                print(f"✅ Message {msg_id} unstarred")
                return jsonify({
                    'success': True, 
                    'starred': False,
                    'message': 'Message removed from starred'
                })
            else:
                return jsonify({'success': False, 'error': 'Failed to unstar'}), 500
        else:
            # Star the message
            insert_query = """
                INSERT INTO STARREDMESSAGES (user_id, msg_id, starred_at)
                VALUES (%s, %s, NOW())
            """
            result = db.execute_update(insert_query, (current_user_id, msg_id))
            
            if result:
                print(f"✅ Message {msg_id} starred")
                return jsonify({
                    'success': True, 
                    'starred': True,
                    'message': 'Message added to starred'
                })
            else:
                return jsonify({'success': False, 'error': 'Failed to star'}), 500
    
    except Exception as e:
        print(f"❌ Error toggling star: {e}")
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500


# =====================================================
# GET ALL STARRED MESSAGES
# =====================================================
@starred_bp.route('/list', methods=['GET'])
@login_required
def get_starred_messages():
    """Get all starred messages for current user"""
    try:
        current_user_id = session.get('user_id')
        
        print(f"📋 Getting starred messages for user {current_user_id}")
        
        # Get all starred messages with full details
        query = """
            SELECT 
                m.msg_id, m.sender_id, m.receiver_id, m.content, 
                m.timestamp, m.status, m.conv_id,
                m.attachment_path, m.attachment_name, m.attachment_type, m.attachment_size,
                m.edited, m.deleted,
                u.username as sender_username,
                sm.starred_at,
                c.type as conversation_type,
                c.name as group_name
            FROM STARREDMESSAGES sm
            JOIN MESSAGE m ON sm.msg_id = m.msg_id
            JOIN USER u ON m.sender_id = u.user_id
            LEFT JOIN CONVERSATION c ON c.conv_id = m.conv_id
            WHERE sm.user_id = %s
            ORDER BY sm.starred_at DESC
            LIMIT 100
        """
        
        messages = db.execute_query(query, (current_user_id,))
        
        if not messages:
            return jsonify({'starred_messages': []})
        
        # Format messages
        formatted_messages = []
        for msg in messages:
            # Get conversation partner name for direct messages
            partner_name = None
            if msg['conversation_type'] == 'direct':
                # Get the other participant
                partner_query = """
                    SELECT u.username 
                    FROM CONVERSATION_PARTICIPANT cp
                    JOIN USER u ON u.user_id = cp.user_id
                    WHERE cp.conversation_id = %s AND cp.user_id != %s
                    LIMIT 1
                """
                partner = db.execute_query(partner_query, (msg['conv_id'], current_user_id))
                if partner:
                    partner_name = partner[0]['username']
            
            formatted_messages.append({
                'msg_id': msg['msg_id'],
                'sender_id': msg['sender_id'],
                'receiver_id': msg['receiver_id'],
                'content': msg['content'],
                'timestamp': msg['timestamp'].isoformat() if msg['timestamp'] else None,
                'starred_at': msg['starred_at'].isoformat() if msg['starred_at'] else None,
                'status': msg['status'],
                'attachment_path': msg['attachment_path'],
                'attachment_name': msg['attachment_name'],
                'attachment_type': msg['attachment_type'],
                'attachment_size': msg['attachment_size'],
                'sender_username': msg['sender_username'],
                'is_mine': msg['sender_id'] == current_user_id,
                'edited': msg.get('edited', False),
                'deleted': msg.get('deleted', False),
                'conversation_type': msg['conversation_type'],
                'conversation_name': msg['group_name'] if msg['conversation_type'] == 'group' else partner_name,
                'conv_id': msg['conv_id']
            })
        
        print(f"✅ Returning {len(formatted_messages)} starred messages")
        return jsonify({'starred_messages': formatted_messages})
    
    except Exception as e:
        print(f"❌ Error getting starred messages: {e}")
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500


# =====================================================
# CLEAR ALL STARRED MESSAGES
# =====================================================
@starred_bp.route('/clear', methods=['DELETE'])
@login_required
def clear_all_starred():
    """Remove all starred messages for current user"""
    try:
        current_user_id = session.get('user_id')
        
        query = "DELETE FROM STARREDMESSAGES WHERE user_id = %s"
        result = db.execute_update(query, (current_user_id,))
        
        return jsonify({
            'success': True,
            'message': 'All starred messages cleared'
        })
    
    except Exception as e:
        print(f"❌ Error clearing starred messages: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500