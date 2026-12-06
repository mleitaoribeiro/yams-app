package yams.core

/** The part of the score sheet a [[Category]] belongs to. */
enum Section:
  case Upper, Lower

/** One box on the score sheet, declared in sheet order. */
enum Category(val section: Section):
  case Ones          extends Category(Section.Upper)
  case Twos          extends Category(Section.Upper)
  case Threes        extends Category(Section.Upper)
  case Fours         extends Category(Section.Upper)
  case Fives         extends Category(Section.Upper)
  case Sixes         extends Category(Section.Upper)
  case ThreeOfAKind  extends Category(Section.Lower)
  case FourOfAKind   extends Category(Section.Lower)
  case FullHouse     extends Category(Section.Lower)
  case SmallStraight extends Category(Section.Lower)
  case LargeStraight extends Category(Section.Lower)
  case Yams          extends Category(Section.Lower)
  case Chance        extends Category(Section.Lower)

object Category:

  /** Upper-section boxes, in sheet order. */
  val upper: List[Category] = Category.values.toList.filter(_.section == Section.Upper)

  /** Lower-section boxes, in sheet order. */
  val lower: List[Category] = Category.values.toList.filter(_.section == Section.Lower)
