import { createServer } from "node:net";

/** A local mail server used only by tests. It keeps each message instead of delivering it. */
export const mails: { to: string; text: string }[] = [];
export const control = { refuse: false, onMail: (mail: { to: string; text: string }) => void mail };

export const smtp = createServer((socket) => {
  let to = "", body = "", reading = false, rest = "";
  socket.write("220 test\r\n");
  socket.on("error", () => {});
  socket.on("data", (chunk) => {
    rest += chunk.toString("utf8");
    for (let end = rest.indexOf("\r\n"); end >= 0; end = rest.indexOf("\r\n")) {
      const line = rest.slice(0, end);
      rest = rest.slice(end + 2);
      if (reading) {
        if (line !== ".") { body += `${line}\n`; continue; }
        reading = false;
        const mail = { to, text: body.replace(/=\n/g, "").replace(/=3D/g, "=") };
        mails.push(mail);
        control.onMail(mail);
        socket.write("250 ok\r\n");
      } else if (/^RCPT TO:/i.test(line)) {
        to = line.match(/<(.*)>/)?.[1] ?? "";
        socket.write(control.refuse ? "550 no\r\n" : "250 ok\r\n");
      } else if (/^DATA/i.test(line)) { reading = true; body = ""; socket.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
      else socket.write("250 ok\r\n");
    }
  });
});
