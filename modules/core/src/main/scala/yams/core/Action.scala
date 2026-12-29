package yams.core

/** Something a player did on their sheet. */
enum Action:
  /** A score entered in a box. */
  case Scored(category: Category, points: Points)

  /** A second Yams, with the box it crossed out. */
  case ExtraYams(crossOut: Category)

  /** A filled box replaced or, when `after` is `None`, emptied. */
  case Corrected(category: Category, before: Points, after: Option[Points])
