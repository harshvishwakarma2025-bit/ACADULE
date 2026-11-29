from flask import jsonify

def success_response(data=None, message="Operation completed successfully.", status_code=200):
    response = {
        "success": True,
        "message": message,
        "data": data if data is not None else {}
    }
    return jsonify(response), status_code

def error_response(message="An error occurred.", error_type="Error", errors=None, status_code=400):
    response = {
        "success": False,
        "error": error_type,
        "message": message
    }
    if errors is not None:
        response["errors"] = errors
    return jsonify(response), status_code