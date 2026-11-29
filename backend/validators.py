import re

def validate_email(email):
    if not email:
        return False
    pattern = r"^[\w\.-]+@[\w\.-]+\.\w+$"
    return bool(re.match(pattern, email))

def validate_positive_integer(value, field_name="Field"):
    try:
        val = int(value)
        if val <= 0:
            return False, f"{field_name} must be a strictly positive integer."
        return True, val
    except (ValueError, TypeError):
        return False, f"{field_name} must be a valid integer."

def validate_payload(data, required_fields):
    if not isinstance(data, dict):
        return False, "Malformed payload; JSON object expected."
    missing = [f for f in required_fields if f not in data or data[f] is None or data[f] == ""]
    if missing:
        return False, f"Missing required parameter(s): {', '.join(missing)}"
    return True, None