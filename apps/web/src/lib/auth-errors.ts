/** Fehler, wie sie der Better-Auth-Client liefert. */
type AuthError = { code?: string; status?: number; message?: string };

/** Abgelehnt, weil die Seite über eine nicht freigegebene Adresse geöffnet wurde (Schutz vor Anfragen fremder Seiten). */
const ORIGIN_CODES = new Set(["INVALID_ORIGIN", "MISSING_OR_NULL_ORIGIN", "CROSS_SITE_NAVIGATION_LOGIN_BLOCKED"]);

/**
 * Deutsche Meldung zu einem Fehler beim Anmelden, Registrieren oder bei der Zwei-Faktor-Anmeldung.
 * `fallback` gilt für alles, was die Eingabe betrifft (z. B. falsches Passwort).
 */
export function authErrorMessage(error: AuthError, fallback: string): string {
  if (error.status === 429) return "Zu viele Versuche. Bitte einen Moment warten und dann noch einmal versuchen.";
  if (error.code && ORIGIN_CODES.has(error.code)) {
    const here = typeof window === "undefined" ? "dieser Adresse" : window.location.host;
    return `Über ${here} ist die Anmeldung nicht freigegeben. Öffne die App über die Adresse, die Server-Update.cmd anzeigt (z. B. https://deine-domain.example), oder bei der App auf dem PC über http://localhost:3000.`;
  }
  switch (error.code) {
    case "REGISTRATION_CLOSED":
      return "Die Registrierung ist geschlossen, es gibt schon ein Konto. Bitte melde dich an.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "Zu dieser E-Mail-Adresse gibt es schon ein Konto. Bitte melde dich an.";
    case "PASSWORD_TOO_SHORT":
      return "Das Passwort ist zu kurz: mindestens 10 Zeichen.";
    case "PASSWORD_TOO_LONG":
      return "Das Passwort ist zu lang.";
    case "INVALID_EMAIL":
      return "Bitte eine gültige E-Mail-Adresse eingeben.";
  }
  return fallback;
}
