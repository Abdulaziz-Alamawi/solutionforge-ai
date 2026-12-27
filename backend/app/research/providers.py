import hashlib
import http.client
import ipaddress
import json
import socket
import ssl
from abc import ABC, abstractmethod
from datetime import timedelta
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx
from sqlalchemy import select

from app.core.config import get_settings
from app.database.base import aware, utcnow
from app.database.session import session_scope
from app.models import ResearchCache


class SearchProvider(ABC):
    name: str

    @abstractmethod
    def search(self, query: str, limit: int = 5) -> list[dict]: ...


class TavilySearch(SearchProvider):
    name = "tavily"

    def search(self, query: str, limit: int = 5) -> list[dict]:
        response = httpx.post(
            "https://api.tavily.com/search",
            headers={"Authorization": f"Bearer {get_settings().tavily_api_key.get_secret_value()}"},
            json={"query": query[:1000], "max_results": limit, "search_depth": "basic"},
            timeout=20,
        )
        response.raise_for_status()
        return [
            {
                "title": item.get("title", ""),
                "url": item.get("url", ""),
                "snippet": item.get("content", ""),
                "published_at": item.get("published_date"),
            }
            for item in response.json().get("results", [])
        ]


class BraveSearch(SearchProvider):
    name = "brave"

    def search(self, query: str, limit: int = 5) -> list[dict]:
        response = httpx.get(
            "https://api.search.brave.com/res/v1/web/search",
            headers={
                "X-Subscription-Token": get_settings().brave_search_api_key.get_secret_value(),
                "Accept": "application/json",
            },
            params={"q": query[:400], "count": limit},
            timeout=20,
        )
        response.raise_for_status()
        return [
            {
                "title": item.get("title", ""),
                "url": item.get("url", ""),
                "snippet": item.get("description", ""),
                "published_at": item.get("page_age"),
            }
            for item in response.json().get("web", {}).get("results", [])
        ]


def get_search_provider() -> SearchProvider | None:
    s = get_settings()
    if s.research_provider == "tavily" and s.tavily_api_key.get_secret_value():
        return TavilySearch()
    if s.research_provider == "brave" and s.brave_search_api_key.get_secret_value():
        return BraveSearch()
    return None


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self.skip = 0
        self.in_title = False
        self.title = ""
        self.metadata: dict[str, str] = {}

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in ("script", "style", "noscript", "svg"):
            self.skip += 1
        if tag == "title":
            self.in_title = True
        if tag == "meta":
            key = (attributes.get("property") or attributes.get("name") or "").lower()
            if key in ("og:site_name", "article:published_time", "date", "publisher"):
                self.metadata[key] = attributes.get("content") or ""
        if tag in ("p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "svg") and self.skip:
            self.skip -= 1
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if not self.skip:
            self.parts.append(data)


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, address: str, port: int):
        super().__init__(host, port=port, timeout=15, context=ssl.create_default_context())
        self.address = address

    def connect(self):
        sock = socket.create_connection((self.address, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def public_address(url: str) -> tuple[str, int, str]:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Only public HTTPS sources can be inspected.")
    port = parsed.port or 443
    if port != 443:
        raise ValueError("Only standard HTTPS ports can be inspected.")
    addresses = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    if not addresses:
        raise ValueError("The source host could not be resolved.")
    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if not ip.is_global:
            raise ValueError("The source address is not public.")
    return parsed.hostname, port, addresses[0][4][0]


def inspect_source(url: str) -> dict:
    for _ in range(4):
        host, port, address = public_address(url)
        parsed = urlsplit(url)
        connection = PinnedHTTPSConnection(host, address, port)
        try:
            path = parsed.path or "/"
            if parsed.query:
                path += "?" + parsed.query
            connection.request(
                "GET", path,
                headers={"User-Agent": "SolutionForgeAI/0.1", "Accept": "text/html,application/pdf,text/plain"},
            )
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                location = response.getheader("Location")
                if not location:
                    raise ValueError("The source returned an invalid redirect.")
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ValueError(f"The source returned HTTP {response.status}.")
            content_type = (response.getheader("Content-Type") or "").lower()
            body = response.read(3 * 1024 * 1024 + 1)
            if len(body) > 3 * 1024 * 1024:
                raise ValueError("The source is too large to inspect.")
            if "application/pdf" in content_type:
                import io

                from pypdf import PdfReader

                reader = PdfReader(io.BytesIO(body))
                text = "\n".join((page.extract_text() or "") for page in reader.pages[:20])
                return {"content": text[:12000], "url": url, "title": "", "publisher": host, "published_at": None}
            if "text/html" in content_type or "text/plain" in content_type:
                decoded = body.decode("utf-8", errors="replace")
                if "text/html" in content_type:
                    parser = PageParser()
                    parser.feed(decoded)
                    text = "\n".join(line.strip() for line in "".join(parser.parts).splitlines() if line.strip())
                    return {
                        "content": text[:12000],
                        "url": url,
                        "title": parser.title.strip(),
                        "publisher": parser.metadata.get("og:site_name") or parser.metadata.get("publisher") or host,
                        "published_at": parser.metadata.get("article:published_time") or parser.metadata.get("date"),
                    }
                return {"content": decoded[:12000], "url": url, "title": "", "publisher": host, "published_at": None}
            raise ValueError("The source content type is not supported.")
        finally:
            connection.close()
    raise ValueError("The source redirected too many times.")


OFFICIAL_DOMAINS = (
    "dell.com", "delltechnologies.com", "hpe.com", "hp.com", "lenovo.com", "cisco.com",
    "netapp.com", "purestorage.com", "ibm.com", "microsoft.com", "azure.com", "aws.amazon.com",
    "amazon.com", "google.com", "cloud.google.com", "oracle.com", "sap.com", "salesforce.com",
    "nvidia.com", "intel.com", "amd.com", "vmware.com", "broadcom.com", "nutanix.com",
    "redhat.com", "veeam.com", "commvault.com", "fortinet.com", "paloaltonetworks.com",
    "juniper.net", "arubanetworks.com", "huawei.com", "supermicro.com", "openai.com",
    "kubernetes.io", "postgresql.org", "ubuntu.com", "canonical.com", "adobe.com",
    "servicenow.com", "workday.com", "odoo.com", "dynamics.com", "cohesity.com",
)


def classify_url(url: str) -> str:
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower()
    if any(host == domain or host.endswith("." + domain) for domain in OFFICIAL_DOMAINS):
        if "datasheet" in parsed.path.lower() or "data-sheet" in parsed.path.lower():
            return "official_datasheet"
        return "official_documentation"
    return "other_web"


PRIORITY = {
    "official_documentation": 0,
    "official_datasheet": 0,
    "vendor_documentation": 1,
    "technical_document": 2,
    "project_document": 2,
    "other_web": 3,
}


def research(user_id: str, organization_id: str, query: str) -> tuple[list[dict], list[str]]:
    provider = get_search_provider()
    if provider is None:
        return [], [
            "Web research is not configured. Research used uploaded documents and the project's available knowledge. "
            "Configure RESEARCH_PROVIDER and its API key to enable approved web search."
        ]
    s = get_settings()
    key = hashlib.sha256(f"{provider.name}:{query.strip().lower()}".encode()).hexdigest()
    with session_scope() as db:
        cached = db.scalar(
            select(ResearchCache).where(
                ResearchCache.owner_id == user_id,
                ResearchCache.organization_id == organization_id,
                ResearchCache.cache_key == key,
            )
        )
        if cached and aware(cached.expires_at) > utcnow():
            return cached.data.get("sources", []), cached.data.get("limitations", [])

    limitations: list[str] = []
    try:
        results = provider.search(query, limit=5)
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        return [], [f"Web research failed ({type(exc).__name__}). Uploaded documents and stored knowledge were used."]

    sources = []
    results = sorted(results, key=lambda r: PRIORITY.get(classify_url(r.get("url", "")), 9))
    for result in results:
        url = result.get("url", "")
        if urlsplit(url).scheme not in ("http", "https"):
            continue
        source = {
            "title": (result.get("title") or url)[:500],
            "url": url,
            "publisher": urlsplit(url).hostname or "",
            "published_at": result.get("published_at"),
            "accessed_at": utcnow().isoformat(),
            "source_type": classify_url(url),
            "content": result.get("snippet", "")[:4000],
            "inspected": False,
        }
        try:
            inspected = inspect_source(url)
            if inspected["content"].strip():
                source.update(
                    content=inspected["content"],
                    url=inspected["url"],
                    publisher=inspected["publisher"] or source["publisher"],
                    published_at=inspected["published_at"] or source["published_at"],
                    inspected=True,
                    source_type=classify_url(inspected["url"]),
                )
        except Exception as exc:
            limitations.append(f"Could not inspect {url}: {type(exc).__name__}. Only the search snippet is available.")
        sources.append(source)
    if not sources:
        limitations.append("The web search returned no usable sources.")

    if s.research_cache_hours:
        with session_scope() as db:
            cached = db.scalar(
                select(ResearchCache).where(
                    ResearchCache.owner_id == user_id,
                    ResearchCache.organization_id == organization_id,
                    ResearchCache.cache_key == key,
                )
            )
            data = json.loads(json.dumps({"sources": sources, "limitations": limitations}))
            expires = utcnow() + timedelta(hours=s.research_cache_hours)
            if cached:
                cached.data = data
                cached.expires_at = expires
            else:
                db.add(ResearchCache(owner_id=user_id, organization_id=organization_id, cache_key=key, data=data, expires_at=expires))
    return sources, limitations
