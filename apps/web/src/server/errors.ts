/** Names of problems a player can be told about. The words are in the language file. */
export type ErrorCode =
  | 'sign_in' | 'name_taken' | 'name_bad' | 'name_missing' | 'not_enough_coins' | 'level_too_low' | 'already_owned' | 'not_owned'
  | 'not_found' | 'too_many' | 'blocked' | 'already_friends' | 'yourself' | 'invalid' | 'not_friends' | 'full'

export class AppError extends Error {
  constructor(readonly code: ErrorCode) { super(code) }
}
