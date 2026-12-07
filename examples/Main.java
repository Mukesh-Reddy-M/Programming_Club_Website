import java.util.Scanner;
import java.util.TreeSet;

public class Main {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        int count = input.nextInt();
        TreeSet<Integer> values = new TreeSet<>();
        for (int i = 0; i < count; i++) {
            values.add(input.nextInt());
        }
        if (values.size() < 2) System.out.println("NONE");
        else System.out.println(values.lower(values.last()));
    }
}
