enum { GLOBAL_2 = 10 } * global_ptr_2;

namespace Ns {

template <typename T> struct Template {
  enum : T { TEMPLATE = 11 };
};

void cpp_function(Ns::Template<int> *t);

} // namespace Ns

Ns::Template<int> template_var;
