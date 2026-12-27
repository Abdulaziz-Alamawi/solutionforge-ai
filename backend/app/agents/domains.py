from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Domain:
    key: str
    name: str
    description: str
    agents: tuple[str, ...]


_domains: dict[str, Domain] = {}


def register_domain(domain: Domain) -> None:
    _domains[domain.key] = domain


for _domain in [
    Domain("infrastructure", "Enterprise Infrastructure", "Servers, virtualization, hyperconverged infrastructure, and high availability.", ("infrastructure",)),
    Domain("storage", "Storage & Data Protection", "Enterprise storage, backup, replication, recovery, and business continuity.", ("storage",)),
    Domain("ai", "Artificial Intelligence", "AI and GPU infrastructure, machine learning, and generative AI platforms.", ("ai", "infrastructure", "storage", "networking")),
    Domain("cloud", "Cloud Computing", "Public, private, and hybrid cloud architecture, migration, and optimization.", ("cloud",)),
    Domain("cybersecurity", "Cybersecurity", "Identity, endpoint and network security, monitoring, and security operations.", ("cybersecurity",)),
    Domain("networking", "Networking & Data Centers", "Switching, routing, wireless, firewalls, and data center design.", ("networking",)),
    Domain("software", "Software Development", "Enterprise software, web applications, APIs, modernization, and integration.", ("software",)),
    Domain("enterprise_apps", "Enterprise Applications & ERP", "ERP, CRM, HR, finance, and business workflow automation.", ("enterprise_apps",)),
    Domain("web_portals", "Websites & Electronic Portals", "Corporate websites, customer and employee portals, and e-commerce.", ("software",)),
    Domain("digital_transformation", "Digital Transformation", "IT modernization, automation, process improvement, and digital strategy.", ("enterprise_apps",)),
]:
    register_domain(_domain)


def get_domain(key: str) -> Domain | None:
    return _domains.get(key)


def list_domains() -> list[dict]:
    return [asdict(d) | {"agents": list(d.agents)} for d in _domains.values()]
