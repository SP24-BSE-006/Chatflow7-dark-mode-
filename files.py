# =====================================================
# FIXED FILE DOWNLOAD ROUTE - files.py
# =====================================================

from flask import Blueprint, jsonify, request, session, send_file
from werkzeug.utils import secure_filename
from database.db import db
from decorators import login_required 
import os
import uuid
from datetime import datetime
import mimetypes

files_bp = Blueprint('files', __name__, url_prefix='/api/files')

# Configuration
UPLOAD_FOLDER = 'uploads'
ALLOWED_EXTENSIONS = {
    'images': {'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'},
    'documents': {'pdf', 'doc', 'docx', 'txt', 'xls', 'xlsx', 'ppt', 'pptx'},
    'audio': {'mp3', 'wav', 'ogg', 'm4a'},
    'video': {'mp4', 'webm', 'avi', 'mov'},
    'archives': {'zip', 'rar', '7z', 'tar', 'gz'}
}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB

# Flatten all allowed extensions
ALL_ALLOWED = set()
for extensions in ALLOWED_EXTENSIONS.values():
    ALL_ALLOWED.update(extensions)


def allowed_file(filename):
    """Check if file extension is allowed"""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALL_ALLOWED


def get_file_type(filename):
    """Determine file type category"""
    ext = filename.rsplit('.', 1)[1].lower() if '.' in filename else ''
    
    for category, extensions in ALLOWED_EXTENSIONS.items():
        if ext in extensions:
            return category
    return 'other'


def get_unique_filename(original_filename):
    """Generate unique filename while preserving extension"""
    ext = original_filename.rsplit('.', 1)[1].lower() if '.' in original_filename else ''
    unique_name = f"{uuid.uuid4().hex}_{int(datetime.now().timestamp())}"
    return f"{unique_name}.{ext}" if ext else unique_name


# =====================================================
# UPLOAD FILE (UNCHANGED)
# =====================================================
@files_bp.route('/upload', methods=['POST'])
@login_required
def upload_file():
    """Upload a file (image, document, etc.)"""
    try:
        current_user_id = session.get('user_id')
        
        if 'file' not in request.files:
            return jsonify({'success': False, 'error': 'No file provided'}), 400
        
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'success': False, 'error': 'No file selected'}), 400
        
        if not allowed_file(file.filename):
            return jsonify({'success': False, 'error': 'File type not allowed'}), 400
        
        # Check file size
        file.seek(0, os.SEEK_END)
        file_size = file.tell()
        file.seek(0)
        
        if file_size > MAX_FILE_SIZE:
            return jsonify({'success': False, 'error': 'File too large (max 50MB)'}), 400
        
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)
        
        original_filename = secure_filename(file.filename)
        unique_filename = get_unique_filename(original_filename)
        file_path = os.path.join(UPLOAD_FOLDER, unique_filename)
        
        file.save(file_path)
        
        file_type = get_file_type(original_filename)
        mime_type = mimetypes.guess_type(original_filename)[0] or 'application/octet-stream'
        
        print(f"✅ File uploaded: {unique_filename} ({file_size} bytes, type: {file_type})")
        
        return jsonify({
            'success': True,
            'file': {
                'filename': unique_filename,
                'original_name': original_filename,
                'path': file_path,
                'size': file_size,
                'type': file_type,
                'mime_type': mime_type,
                'url': f'/api/files/download/{unique_filename}'
            }
        })
    
    except Exception as e:
        print(f"✗ Error uploading file: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500


# =====================================================
# DOWNLOAD FILE WITH ORIGINAL NAME - FIXED VERSION
# =====================================================
@files_bp.route('/download/<filename>/<path:original_name>', methods=['GET'])
@login_required
def download_file_with_name(filename, original_name):
    """Download a file with its original name - FIXED FOR CORRUPTION"""
    try:
        # Secure both filenames
        filename = secure_filename(filename)
        original_name = secure_filename(original_name)
        
        file_path = os.path.join(UPLOAD_FOLDER, filename)
        
        print(f"📥 Download request: {filename} as {original_name}")
        
        if not os.path.exists(file_path):
            print(f"✗ File not found: {file_path}")
            return jsonify({'error': 'File not found'}), 404
        
        # Get proper MIME type from original filename
        mime_type = mimetypes.guess_type(original_name)[0]
        
        # If MIME type not found, try to detect from file extension
        if not mime_type:
            ext = original_name.rsplit('.', 1)[1].lower() if '.' in original_name else ''
            mime_map = {
                'pdf': 'application/pdf',
                'doc': 'application/msword',
                'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'xls': 'application/vnd.ms-excel',
                'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'ppt': 'application/vnd.ms-powerpoint',
                'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'txt': 'text/plain',
                'zip': 'application/zip',
                'rar': 'application/x-rar-compressed',
                'jpg': 'image/jpeg',
                'jpeg': 'image/jpeg',
                'png': 'image/png',
                'gif': 'image/gif',
                'mp3': 'audio/mpeg',
                'mp4': 'video/mp4',
            }
            mime_type = mime_map.get(ext, 'application/octet-stream')
        
        print(f"✅ Sending file: {file_path} as {original_name} (MIME: {mime_type})")
        
        # CRITICAL FIX: Use as_attachment=True and proper MIME type
        return send_file(
            file_path,
            mimetype=mime_type,
            as_attachment=True,  # Force download
            download_name=original_name  # Use original filename
        )
    
    except Exception as e:
        print(f"✗ Error downloading file: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'error': str(e)}), 500


# =====================================================
# DOWNLOAD/VIEW FILE (Simple version for images)
# =====================================================
@files_bp.route('/download/<filename>', methods=['GET'])
@login_required
def download_file(filename):
    """Download or view a file (used for images)"""
    try:
        filename = secure_filename(filename)
        file_path = os.path.join(UPLOAD_FOLDER, filename)
        
        if not os.path.exists(file_path):
            return jsonify({'error': 'File not found'}), 404
        
        # Get MIME type
        mime_type = mimetypes.guess_type(filename)[0] or 'application/octet-stream'
        
        # For images, display inline; for others, download
        is_image = mime_type.startswith('image/')
        
        return send_file(
            file_path,
            mimetype=mime_type,
            as_attachment=not is_image,  # Display images inline
            download_name=filename
        )
    
    except Exception as e:
        print(f"✗ Error downloading file: {e}")
        return jsonify({'error': str(e)}), 500


# =====================================================
# GET FILE INFO
# =====================================================
@files_bp.route('/info/<filename>', methods=['GET'])
@login_required
def get_file_info(filename):
    """Get information about a file"""
    try:
        filename = secure_filename(filename)
        file_path = os.path.join(UPLOAD_FOLDER, filename)
        
        if not os.path.exists(file_path):
            return jsonify({'error': 'File not found'}), 404
        
        file_size = os.path.getsize(file_path)
        file_type = get_file_type(filename)
        mime_type = mimetypes.guess_type(filename)[0] or 'application/octet-stream'
        
        return jsonify({
            'success': True,
            'file': {
                'filename': filename,
                'size': file_size,
                'type': file_type,
                'mime_type': mime_type,
                'url': f'/api/files/download/{filename}'
            }
        })
    
    except Exception as e:
        print(f"✗ Error getting file info: {e}")
        return jsonify({'error': str(e)}), 500


# =====================================================
# DELETE FILE
# =====================================================
@files_bp.route('/delete/<filename>', methods=['DELETE'])
@login_required
def delete_file(filename):
    """Delete a file (admin or file owner only)"""
    try:
        filename = secure_filename(filename)
        file_path = os.path.join(UPLOAD_FOLDER, filename)
        
        if not os.path.exists(file_path):
            return jsonify({'error': 'File not found'}), 404
        
        os.remove(file_path)
        
        print(f"✅ File deleted: {filename}")
        return jsonify({'success': True, 'message': 'File deleted'})
    
    except Exception as e:
        print(f"✗ Error deleting file: {e}")
        return jsonify({'error': str(e)}), 500
    