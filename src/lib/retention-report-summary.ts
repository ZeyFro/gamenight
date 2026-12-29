import type { RetentionRunReport } from "@/lib/retention-runner";

/**
 * Compteurs seuls d'un passage de rétention, destinés au journal du cron (aucun identifiant, aucun contenu).
 * Sans eux, le rapport de simulation (`dryRun: true`) est calculé puis jeté : rien ne dit ce qu'un passage réel
 * effacerait, et la relecture exigée avant `RETENTION_CLEANUP_MODE=execute` serait impossible.
 * Tolère un rapport partiel (volet absent = nul) : un volet en échec reste `null` dans le rapport.
 */
export function summarizeRetentionReport(report: Partial<RetentionRunReport>) {
  return {
    chatSessions: report.chat?.candidateSessionIds.length ?? 0,
    chatMessages: report.chat?.messagesAffected ?? 0,
    discordSessions: report.discordCleanup?.sessionsEnqueued.length ?? 0,
    discordTournaments: report.discordCleanup?.tournamentsEnqueued.length ?? 0,
    sessionsCandidates: report.sessionRowPurge?.candidateSessionIds.length ?? 0,
    sessionsPurged: report.sessionRowPurge?.purgedSessionIds.length ?? 0,
    sessionsBlocked: report.sessionRowPurge?.blockedSessions.length ?? 0,
    yearRecapExpiredRows: report.yearRecapExpiredRows ?? 0,
    tournamentsCandidates: report.tournamentRowPurge?.candidateTournamentIds.length ?? 0,
    tournamentsPurged: report.tournamentRowPurge?.purgedTournamentIds.length ?? 0,
    instantSessionsCandidates: report.instantSessionRowPurge?.candidateInstantSessionIds.length ?? 0,
    instantSessionsPurged: report.instantSessionRowPurge?.purgedInstantSessionIds.length ?? 0,
    notifications: report.notifications?.notificationsAffected ?? 0,
    deliveries: report.technicalData?.deliveriesAffected ?? 0,
    voiceExpired:
      (report.voicePresence?.expiredIntervals ?? 0) +
      (report.voicePresence?.expiredConsents ?? 0) +
      (report.voicePresence?.expiredGaps ?? 0) +
      (report.voicePresence?.expiredControls ?? 0),
  };
}
