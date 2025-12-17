# decorators.py
from flask import session, redirect, url_for, flash
from functools import wraps

def login_required(f):
    """
    Decorator to require login for a route
    Usage: @login_required above any route function
    """
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            flash('Please login first', 'error')
            return redirect(url_for('auth.login'))
        return f(*args, **kwargs)
    
    return decorated_function