export type RoundtableEvent = {
  id: string;
  name: string;
  startsAt: string;
  checkInOpensAt: string;
  checkInClosesAt: string;
  checkInOpen: boolean;
  timeZone: string;
  points: number;
};

export type RoundtableCheckInStatus = {
  event: RoundtableEvent;
  authenticated: boolean;
  needsOnboarding: boolean;
  canCheckIn: boolean;
  unavailableReason: string | null;
  checkedIn: boolean;
  pointsAwarded: number;
  totalPoints: number | null;
  memberName: string | null;
};

export type RoundtableCheckInResult = {
  event: RoundtableEvent;
  alreadyCheckedIn: boolean;
  pointsAwarded: number;
  totalPoints: number;
  stampId: string | null;
  activityId: string | null;
};
