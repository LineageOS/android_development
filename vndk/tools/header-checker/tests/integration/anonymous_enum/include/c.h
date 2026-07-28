// valid in C but invalid in C++
enum : int { RETURN = 1 } * return_anonymous() {
  static int a = 1;
  return (void *)&a;
}
