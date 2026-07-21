typedef struct {
  volatile struct {
    int nested1;
  } field1;
  struct {
    struct {
      int nested2;
    };
    struct {
      char nested3;
    };
  } field2;
  struct {
    int nested4;
  } *field3;
} Struct;

struct {
  int field1;
} global_variable, global_array[2];

#ifdef __cplusplus
extern "C" {
#endif
void c_function(Struct *s);
void cpp_function(Struct *s);
#ifdef __cplusplus
}
#endif
