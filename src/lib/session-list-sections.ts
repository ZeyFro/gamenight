export function partitionSessionList<T extends { date: Date; status: string; createdById: string }>(
  sessions: T[], viewerId: string, now: Date
) {
  const pastVotingToClose = sessions.filter((session) =>
    session.status === "VOTING" && session.date.getTime() < now.getTime() && session.createdById === viewerId
  );
  const upcoming = sessions
    .filter((session) => (session.status === "VOTING" || session.status === "SCHEDULED") && session.date.getTime() >= now.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return { upcoming, pastVotingToClose };
}
