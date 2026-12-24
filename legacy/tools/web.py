import requests


def fetch_url(url: str, method: str = "GET", timeout: int = 15) -> str:
    """Fetch a URL over HTTP(S) and return the status code and response body (truncated to 3000 chars)."""
    try:
        response = requests.request(method.upper(), url, timeout=timeout)
    except requests.RequestException as error:
        return f"Error fetching '{url}': {error}"
    body = response.text[:3000]
    return f"status_code: {response.status_code}\nbody:\n{body}"
