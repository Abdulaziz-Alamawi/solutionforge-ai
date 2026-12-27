"""Forward IPv6 loopback connections to the local IPv4 application servers."""
import asyncio
import socket

PORTS = (3000, 8000)


async def copy(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
        if writer.can_write_eof():
            writer.write_eof()
    except (ConnectionError, OSError):
        pass


async def forward(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, port: int) -> None:
    upstream_writer = None
    tasks = []
    try:
        upstream_reader, upstream_writer = await asyncio.wait_for(
            asyncio.open_connection("127.0.0.1", port), timeout=5
        )
        tasks = [
            asyncio.create_task(copy(reader, upstream_writer)),
            asyncio.create_task(copy(upstream_reader, writer)),
        ]
        await asyncio.gather(*tasks)
    except (ConnectionError, OSError, TimeoutError):
        pass
    finally:
        for task in tasks:
            task.cancel()
        for stream in (writer, upstream_writer):
            if stream is not None:
                stream.close()


async def main() -> None:
    servers = []
    for port in PORTS:
        async def handler(reader, writer, port=port):
            await forward(reader, writer, port)

        server = await asyncio.start_server(handler, host="::1", port=port, family=socket.AF_INET6)
        servers.append(server)
        print(f"Forwarding [::1]:{port} to 127.0.0.1:{port}", flush=True)
    await asyncio.gather(*(server.serve_forever() for server in servers))


if __name__ == "__main__":
    asyncio.run(main())
