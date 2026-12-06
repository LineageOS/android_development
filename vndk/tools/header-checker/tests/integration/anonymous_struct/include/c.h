// valid in C but invalid in C++
struct {
  int return_value;
} *return_anonymous() {
  static int a = 1;
  return (void *)&a;
}
