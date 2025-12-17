from flask import Blueprint, render_template, request, redirect, url_for, session, flash, jsonify, send_file
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from database.db import db
from decorators import login_required 
import re
import os
import uuid
from datetime import datetime

# Main auth blueprint for /auth routes
auth_bp = Blueprint('auth', __name__, url_prefix='/auth')

# API blueprint for /api/auth routes
api_auth_bp = Blueprint('api_auth', __name__, url_prefix='/api/auth')

# =====================================================
# SIGNUP ROUTE
# =====================================================
@auth_bp.route('/signup', methods=['GET', 'POST'])
def signup():
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        email = request.form.get('email', '').strip()
        password = request.form.get('password', '')
        confirm_password = request.form.get('confirm_password', '')
        
        errors = []
        
        if not username or not email or not password or not confirm_password:
            errors.append('All fields are required')
        
        if username and len(username) < 3:
            errors.append('Username must be at least 3 characters long')
        
        if username and len(username) > 50:
            errors.append('Username must be less than 50 characters')
        
        email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
        if email and not re.match(email_pattern, email):
            errors.append('Invalid email format')
        
        if password and len(password) < 6:
            errors.append('Password must be at least 6 characters long')
        
        if password != confirm_password:
            errors.append('Passwords do not match')
        
        if errors:
            for error in errors:
                flash(error, 'error')
            return redirect(url_for('auth.signup'))
        
        query = "SELECT user_id FROM USER WHERE username = %s"
        result = db.execute_query(query, (username,))
        if result:
            flash('Username already exists', 'error')
            return redirect(url_for('auth.signup'))
        
        query = "SELECT user_id FROM USER WHERE email = %s"
        result = db.execute_query(query, (email,))
        if result:
            flash('Email already exists', 'error')
            return redirect(url_for('auth.signup'))
        
        password_hash = generate_password_hash(password)
        
        query = "INSERT INTO USER (username, email, password_hash, status) VALUES (%s, %s, %s, %s)"
        rows_affected = db.execute_update(query, (username, email, password_hash, 'offline'))
        
        if rows_affected:
            user_id = db.get_insert_id()
            session['user_id'] = user_id
            session['username'] = username
            flash('Registration successful! Welcome to Messaging App', 'success')
            return redirect(url_for('dashboard'))
        else:
            flash('Registration failed. Please try again', 'error')
            return redirect(url_for('auth.signup'))
    
    return render_template('signup.html')


# =====================================================
# LOGIN ROUTE
# =====================================================
@auth_bp.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username_or_email = request.form.get('username_or_email', '').strip()
        password = request.form.get('password', '')
        
        if not username_or_email or not password:
            flash('Username/Email and password are required', 'error')
            return redirect(url_for('auth.login'))
        
        query = "SELECT user_id, username, email, password_hash FROM USER WHERE username = %s OR email = %s"
        result = db.execute_query(query, (username_or_email, username_or_email))
        
        if not result:
            flash('Invalid username/email or password', 'error')
            return redirect(url_for('auth.login'))
        
        user = result[0]
        
        if not check_password_hash(user['password_hash'], password):
            flash('Invalid username/email or password', 'error')
            return redirect(url_for('auth.login'))
        
        query = "UPDATE USER SET status = %s, last_active = NOW() WHERE user_id = %s"
        db.execute_update(query, ('online', user['user_id']))
        
        session['user_id'] = user['user_id']
        session['username'] = user['username']
        session['email'] = user['email']
        
        flash(f'Welcome back, {user["username"]}!', 'success')
        return redirect(url_for('dashboard'))
    
    return render_template('login.html')


# =====================================================
# LOGOUT ROUTE
# =====================================================
@auth_bp.route('/logout')
def logout():
    if 'user_id' in session:
        user_id = session['user_id']
        query = "UPDATE USER SET status = %s WHERE user_id = %s"
        db.execute_update(query, ('offline', user_id))
    
    session.clear()
    flash('You have been logged out', 'success')
    return redirect(url_for('auth.login'))


# =====================================================
# PROFILE PICTURE FUNCTIONS (API ROUTES)
# =====================================================

@api_auth_bp.route('/upload-profile-pic', methods=['POST'])
@login_required
def upload_profile_pic():
    """Upload or update user's profile picture"""
    try:
        current_user_id = session.get('user_id')
        print(f"📸 Upload request from user {current_user_id}")
        
        if 'profile_pic' not in request.files:
            return jsonify({'success': False, 'error': 'No file provided'}), 400
        
        file = request.files['profile_pic']
        
        if file.filename == '':
            return jsonify({'success': False, 'error': 'No file selected'}), 400
        
        allowed_extensions = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
        if '.' not in file.filename or \
           file.filename.rsplit('.', 1)[1].lower() not in allowed_extensions:
            return jsonify({'success': False, 'error': 'Only image files allowed'}), 400
        
        file.seek(0, os.SEEK_END)
        file_size = file.tell()
        file.seek(0)
        
        if file_size > 5 * 1024 * 1024:
            return jsonify({'success': False, 'error': 'File too large (max 5MB)'}), 400
        
        profiles_folder = os.path.join('uploads', 'profiles')
        os.makedirs(profiles_folder, exist_ok=True)
        
        ext = file.filename.rsplit('.', 1)[1].lower()
        unique_filename = f"{uuid.uuid4().hex}_{int(datetime.now().timestamp())}.{ext}"
        file_path = os.path.join(profiles_folder, unique_filename)
        
        # Delete old profile picture
        old_pic_query = "SELECT profile_picture FROM USER WHERE user_id = %s"
        old_pic = db.execute_query(old_pic_query, (current_user_id,))
        
        if old_pic and old_pic[0].get('profile_picture'):
            old_path = os.path.join(profiles_folder, old_pic[0]['profile_picture'])
            if os.path.exists(old_path):
                try:
                    os.remove(old_path)
                    print(f"🗑️ Deleted old profile picture")
                except Exception as e:
                    print(f"⚠️ Could not delete old picture: {e}")
        
        # Save new file
        file.save(file_path)
        print(f"✅ Profile picture saved: {unique_filename}")
        
        # Update database
        update_query = "UPDATE USER SET profile_picture = %s WHERE user_id = %s"
        db.execute_update(update_query, (unique_filename, current_user_id))
        print(f"✅ Database updated")
        
        return jsonify({
            'success': True,
            'filename': unique_filename,
            'url': f'/api/auth/profile-pic/{unique_filename}'
        })
    
    except Exception as e:
        print(f"❌ Error uploading profile picture: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500


@api_auth_bp.route('/profile-pic/<filename>', methods=['GET'])
def get_profile_pic(filename):
    """Get user's profile picture"""
    try:
        print(f"📷 Getting profile picture: {filename}")
        
        if filename == 'default':
            # Generate default avatar with initials
            from flask import make_response, session
            from PIL import Image, ImageDraw, ImageFont
            import io
            
            # Get user's initials from session
            username = session.get('username', 'U')
            initials = username[:2].upper()
            
            # Create image
            size = 200
            img = Image.new('RGB', (size, size), color='#667eea')
            draw = ImageDraw.Draw(img)
            
            # Try to use a font, fallback to default if not available
            try:
                font = ImageFont.truetype("arial.ttf", 80)
            except:
                font = ImageFont.load_default()
            
            # Calculate text position (center)
            text_bbox = draw.textbbox((0, 0), initials, font=font)
            text_width = text_bbox[2] - text_bbox[0]
            text_height = text_bbox[3] - text_bbox[1]
            position = ((size - text_width) // 2, (size - text_height) // 2 - 10)
            
            # Draw text
            draw.text(position, initials, fill='white', font=font)
            
            # Convert to bytes
            img_io = io.BytesIO()
            img.save(img_io, 'PNG')
            img_io.seek(0)
            
            response = make_response(img_io.getvalue())
            response.headers['Content-Type'] = 'image/png'
            response.headers['Cache-Control'] = 'no-cache'
            return response
        
        filename = secure_filename(filename)
        file_path = os.path.join('uploads', 'profiles', filename)
        
        if not os.path.exists(file_path):
            print(f"⚠️ Profile picture not found: {file_path}")
            return get_profile_pic('default')
        
        ext = filename.rsplit('.', 1)[1].lower() if '.' in filename else 'jpg'
        mimetypes = {
            'png': 'image/png',
            'jpg': 'image/jpeg',
            'jpeg': 'image/jpeg',
            'gif': 'image/gif',
            'webp': 'image/webp'
        }
        mimetype = mimetypes.get(ext, 'image/jpeg')
        
        return send_file(file_path, mimetype=mimetype)
    
    except Exception as e:
        print(f"❌ Error getting profile picture: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'error': str(e)}), 500

@api_auth_bp.route('/current-user-profile', methods=['GET'])
@login_required
def get_current_user_profile():
    """Get current user's profile information"""
    try:
        current_user_id = session.get('user_id')
        print(f"👤 Getting profile for user {current_user_id}")
        
        query = "SELECT username, email, profile_picture, status FROM USER WHERE user_id = %s"
        result = db.execute_query(query, (current_user_id,))
        
        if result:
            user = result[0]
            return jsonify({
                'success': True,
                'user_id': current_user_id,
                'username': user['username'],
                'email': user['email'],
                'profile_picture': user.get('profile_picture'),
                'status': user['status']
            })
        
        return jsonify({'success': False, 'error': 'User not found'}), 404
    
    except Exception as e:
        print(f"❌ Error getting user profile: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500


@api_auth_bp.route('/delete-profile-pic', methods=['DELETE'])
@login_required
def delete_profile_pic():
    """Delete user's profile picture"""
    try:
        current_user_id = session.get('user_id')
        print(f"🗑️ Deleting profile picture for user {current_user_id}")
        
        query = "SELECT profile_picture FROM USER WHERE user_id = %s"
        result = db.execute_query(query, (current_user_id,))
        
        if result and result[0].get('profile_picture'):
            filename = result[0]['profile_picture']
            file_path = os.path.join('uploads', 'profiles', filename)
            
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                    print(f"✅ Deleted profile picture file")
                except Exception as e:
                    print(f"⚠️ Could not delete file: {e}")
            
            update_query = "UPDATE USER SET profile_picture = NULL WHERE user_id = %s"
            db.execute_update(update_query, (current_user_id,))
            print(f"✅ Database updated")
            
            return jsonify({'success': True, 'message': 'Profile picture deleted'})
        
        return jsonify({'success': False, 'error': 'No profile picture to delete'}), 404
    
    except Exception as e:
        print(f"❌ Error deleting profile picture: {e}")
        import traceback
        print(traceback.format_exc())
        return jsonify({'success': False, 'error': str(e)}), 500