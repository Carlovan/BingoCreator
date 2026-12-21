package bingo;

import java.util.List;

public interface BingoCard {
	final static int ROWS = 3;
	final static int COLUMNS = 9;

	/**
	 * @return the number of values in this card
	 */
	int getValuesCount();

	/**
	 * @return the list of values in this card
	 */
	List<Integer> getValues();

	/**
	 * @return the number in the given cell, or null if the cell is empty
	 */
	Integer getValue(int row, int col);

	/**
	 * @return this card's ID
	 */
	int getID();

	/**
	 * @return the ID of the carnet this card belongs to
	 */
	int getCarnetID();

}
