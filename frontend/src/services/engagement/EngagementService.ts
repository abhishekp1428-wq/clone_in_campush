/** The student's invite code and what it has earned, with the server's own numbers. */
export interface InviteSummary {
  code: string;
  friendsJoined: number;
  swapsEarned: number;
  /** Epoch ms until which a friend's code can still be entered; null when it can't. */
  redeemUntil: number | null;
  joinBonus: number;
  crushBonus: number;
  crushPlusBonus: number;
  monthlyLimit: number;
}

export interface CheckIn {
  streakDays: number;
  /** True when this check-in finished a streak and a bonus swap was given. */
  rewarded: boolean;
  daysToReward: number;
  rewardsLeftThisMonth: number;
}

export interface EngagementService {
  invite(): Promise<InviteSummary>;
  /** Enters a friend's code; resolves to the swaps given for it. */
  redeem(code: string): Promise<number>;
  checkIn(): Promise<CheckIn>;
}
