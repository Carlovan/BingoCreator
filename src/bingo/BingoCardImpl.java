package bingo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

public class BingoCardImpl implements BingoCard {
	public final static int DEFAULT_MAX_VALUE = 90;
	public final static int DEFAULT_MIN_VALUE = 1;
	private static final int NUMBERS_PER_ROW = 5;
	private int ID;
	private int carnetID;
	private final Integer[][] grid = new Integer[ROWS][COLUMNS];
	private final List<Integer> values = new ArrayList<>();

	BingoCardImpl(final int ID, final int carnetID) {
		this.ID = ID;
		this.carnetID = carnetID;

		final Random rand = new Random();
		// Each row picks 5 different columns, so a column never gets two numbers in the same row
		for (int r = 0; r < ROWS; r++) {
			final List<Integer> columns = new ArrayList<>();
			for (int c = 0; c < COLUMNS; c++) {
				columns.add(c);
			}
			Collections.shuffle(columns, rand);
			for (int i = 0; i < NUMBERS_PER_ROW; i++) {
				this.grid[r][columns.get(i)] = 0;
			}
		}
		// Fill the used cells with distinct numbers of their column, ascending top to bottom
		for (int c = 0; c < COLUMNS; c++) {
			int count = 0;
			for (int r = 0; r < ROWS; r++) {
				if (this.grid[r][c] != null) {
					count++;
				}
			}
			final List<Integer> pool = new ArrayList<>();
			for (int v = minValue(c); v <= maxValue(c); v++) {
				pool.add(v);
			}
			Collections.shuffle(pool, rand);
			final List<Integer> picked = new ArrayList<>(pool.subList(0, count));
			Collections.sort(picked);
			int i = 0;
			for (int r = 0; r < ROWS; r++) {
				if (this.grid[r][c] != null) {
					this.grid[r][c] = picked.get(i++);
				}
			}
		}
		for (final Integer[] row : this.grid) {
			for (final Integer v : row) {
				if (v != null) {
					this.values.add(v);
				}
			}
		}
		Collections.sort(this.values);
	}

	private static int minValue(final int column) {
		return column == 0 ? DEFAULT_MIN_VALUE : column * 10;
	}

	private static int maxValue(final int column) {
		return column == COLUMNS - 1 ? DEFAULT_MAX_VALUE : column * 10 + 9;
	}

	public void setID(final int val) {
		this.ID = val;
	}

	public void setCarnetID(final int val) {
		this.carnetID = val;
	}

	@Override
	public int getValuesCount() {
		return this.values.size();
	}

	@Override
	public List<Integer> getValues() {
		return Collections.unmodifiableList(this.values);
	}

	@Override
	public Integer getValue(final int row, final int col) {
		return this.grid[row][col];
	}

	@Override
	public int getID() {
		return this.ID;
	}

	@Override
	public int getCarnetID() {
		return this.carnetID;
	}

	@Override
	public String toString() {
		final StringBuilder b = new StringBuilder();
		b.append("BingoCard[");
		b.append(this.getID());
		b.append(", ");
		b.append(this.getCarnetID());
		b.append(", ");
		b.append(this.getValues().toString());
		return b.toString();
	}

	@Override
	public int hashCode() {
		final int prime = 31;
		int hash = 7;
		hash = prime * hash + this.ID;
		hash = prime * hash + this.carnetID;
		hash = prime * hash + this.values.hashCode();
		return hash;
	}

	@Override
	public boolean equals(final Object o) {
		if (o == null) {
			return false;
		}
		if (!this.getClass().equals(o.getClass())) {
			return false;
		}
		final BingoCardImpl other = (BingoCardImpl) o;
		if (this.ID != other.ID || this.carnetID != other.carnetID || !this.values.equals(other.values)) {
			return false;
		}
		return true;
	}

}
