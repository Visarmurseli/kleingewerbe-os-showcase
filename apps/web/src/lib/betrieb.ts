/**
 * Wo die App läuft: "server" setzt deploy/oracle/docker-compose.yml (Oracle-Server, öffentlich mit HTTPS),
 * sonst der eigene PC mit deploy/local. Steuert nur Hinweistexte, etwa welche Datei man doppelklickt.
 */
export function onServer(): boolean {
  return process.env.KOS_BETRIEB === "server";
}
