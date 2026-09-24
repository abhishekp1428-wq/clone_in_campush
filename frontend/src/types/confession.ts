/**
 * A post on the campus confessions wall. It carries the author's handle and
 * never their name, so saying something honest doesn't mean saying who you are.
 */
export interface Confession {
  id: string;
  /** The author's handle, without the "@". */
  username: string;
  text: string;
  createdAt: number;
  /** How many people loved it, the viewer included. */
  loves: number;
  lovedByMe: boolean;
  /** Written by the viewer (they can delete it). */
  mine: boolean;
}
