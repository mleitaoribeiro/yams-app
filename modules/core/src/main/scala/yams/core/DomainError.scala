package yams.core

/** Every business-rule violation. The server maps each case to an HTTP status and a stable code. */
enum DomainError:
  case InvalidPoints(category: Category, value: Int)
  case CategoryAlreadyFilled(category: Category)
  case ExtraYamsNotAllowed
  case InvalidPlayerName(value: String)
  case InvalidJoinCode(value: String)
  case NameTaken(name: String)
  case GameFull
  case GameAlreadyStarted
  case NotHost
  case GameNotStarted
  case GameFinished
  case GameNotFinished
  case StaleTurn
  case UnknownPlayer
  case NothingToUndo
  case GameCancelled
  case StalePlayers
  case PlayerNotRemovable
  case CorrectionNotAllowed(category: Category)
